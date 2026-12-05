#!/usr/bin/env python3
"""Generate Goat Lips posters with OpenAI's Images API.

The key never passes through this script's output or any file. Two ways it can reach OpenAI:
  1. Network secret (preferred): the key is stored once on the cloud environment for the host
     api.openai.com. The agent proxy adds the Authorization header after a request leaves this
     machine, so the session never holds the key. Nothing to set here.
  2. OPENAI_API_KEY environment variable, if one is set on the environment.
Check the current Images API reference before the first paid call: model names and parameters change.

  python3 gen_openai.py models                  list the image models this key can use
  python3 gen_openai.py show N1                 print the prompt for one poster (no call, no cost)
  python3 gen_openai.py make N1 [N2 ...] [--n 1] [--model ID] [--size 1088x1360] [--quality high]
  python3 gen_openai.py make all                every poster in formats.json that has no file in dl/ yet

Each image is one paid generation. Results land in dl/<ID>_<k>.png. Do not re-run a poster to "retry" unless a check failed.
"""
import base64, json, os, re, sys, uuid, urllib.request, urllib.error
ROOT = os.path.dirname(os.path.abspath(__file__))
API = 'https://api.openai.com/v1'
SPEC = json.load(open(os.path.join(ROOT, 'formats.json'), encoding='utf-8'))

def key():
    """Key from the environment, or '' when the environment keeps it as a network secret."""
    return os.environ.get('OPENAI_API_KEY', '').strip()

NO_KEY = ('OpenAI answered 401 and this session has no key of its own. Store the key once on the cloud '
          'environment as a network secret for api.openai.com (header Authorization, prefix Bearer), '
          'or set OPENAI_API_KEY in its environment variables, then run this again.')

def call(path, fields=None, files=None, timeout=600):
    """POST multipart when fields are given, else GET. Returns parsed JSON; raises with the API's own message on failure."""
    k = key()
    headers = {'Authorization': 'Bearer ' + k} if k else {}
    data = None
    if fields is not None:
        b = uuid.uuid4().hex; parts = []
        for name, val in fields.items():
            parts.append(f'--{b}\r\nContent-Disposition: form-data; name="{name}"\r\n\r\n'.encode() + str(val).encode('utf-8') + b'\r\n')
        for name, fp in (files or []):
            ext = os.path.splitext(fp)[1].lower().lstrip('.'); mime = {'png': 'image/png', 'jpg': 'image/jpeg', 'jpeg': 'image/jpeg', 'webp': 'image/webp'}[ext]
            parts.append(f'--{b}\r\nContent-Disposition: form-data; name="{name}"; filename="{os.path.basename(fp)}"\r\nContent-Type: {mime}\r\n\r\n'.encode() + open(fp, 'rb').read() + b'\r\n')
        data = b''.join(parts) + f'--{b}--\r\n'.encode()
        headers['Content-Type'] = 'multipart/form-data; boundary=' + b
    req = urllib.request.Request(API + path, data=data, headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        body = e.read().decode('utf-8', 'replace')
        try: msg = json.loads(body)['error']['message']
        except Exception: msg = body[:300]
        if e.code == 401 and not k: sys.exit(NO_KEY)
        raise RuntimeError(f'HTTP {e.code}: {msg}') from None

def image_models():
    ids = sorted(m['id'] for m in call('/models')['data'] if 'image' in m['id'])
    return ids

def pick_model():
    ids = [i for i in image_models() if i.startswith('gpt-image')]
    if not ids: sys.exit('No gpt-image model is available to this key.')
    num = lambda s: [int(x) for x in re.findall(r'\d+', s)] or [0]
    return sorted(ids, key=lambda s: (num(s), s))[-1]

def prompt_for(pid):
    p = next(x for x in SPEC['posters'] if x['id'] == pid)
    return SPEC['templates'][p['template']].format(**p), p

def make(pid, n=1, model=None, size=None, quality=None):
    prompt, p = prompt_for(pid)
    d = SPEC['defaults']; model = model or os.environ.get('GL_IMAGE_MODEL') or pick_model()
    fields = {'model': model, 'prompt': prompt, 'size': size or d['size'], 'quality': quality or d['quality'], 'n': n}
    ref = os.path.join(ROOT, d['reference'])
    print(f'{pid}: {model}, {fields["size"]}, {fields["quality"]}, n={n} ... ', end='', flush=True)
    out = call('/images/edits', fields, [('image[]', ref)])        # the mascot goes in as the reference image
    os.makedirs(os.path.join(ROOT, 'dl'), exist_ok=True); saved = []
    for k, item in enumerate(out['data'], 1):
        fp = os.path.join(ROOT, 'dl', f'{pid}_{k}.png')
        open(fp, 'wb').write(base64.b64decode(item['b64_json'])); saved.append(os.path.basename(fp))
    json.dump({'id': pid, 'model': model, 'fields': {k: v for k, v in fields.items() if k != 'prompt'}, 'usage': out.get('usage'), 'files': saved},
              open(os.path.join(ROOT, 'dl', f'{pid}.json'), 'w'), indent=1)
    print('saved', ', '.join(saved), '| usage:', out.get('usage'))

if __name__ == '__main__':
    a = sys.argv[1:]
    if not a or a[0] in ('-h', '--help'): sys.exit(__doc__)
    opt = lambda f, d=None: (a[a.index(f) + 1] if f in a else d)
    if a[0] == 'models': print('\n'.join(image_models()))
    elif a[0] == 'show': print(prompt_for(a[1])[0])
    elif a[0] == 'make':
        ids = [x for x in a[1:] if not x.startswith('--') and x not in (opt('--n'), opt('--model'), opt('--size'), opt('--quality'))]
        if ids == ['all']:
            ids = [p['id'] for p in SPEC['posters'] if not os.path.exists(os.path.join(ROOT, 'dl', p['id'] + '_1.png'))]
        key(); print('posters:', ', '.join(ids), '| images:', len(ids) * int(opt('--n', 1)))
        for pid in ids: make(pid, int(opt('--n', 1)), opt('--model'), opt('--size'), opt('--quality'))
    else: sys.exit(__doc__)
