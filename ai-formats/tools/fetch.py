"""Fetch finished generations for a run into ../dl. Usage: python3 -I fetch.py status1.json [status2.json ...]"""
import json, sys, os, subprocess
HERE = os.path.dirname(os.path.abspath(__file__))
AI = os.path.dirname(HERE)
DL = os.path.join(AI, 'dl')
run = json.load(open(os.path.join(AI, 'run1.json')))
gen = {}
for p in sys.argv[1:]:
    d = json.load(open(p))
    t = json.loads(d[0]['text'])
    def walk(o):
        if isinstance(o, dict):
            if 'id' in o and 'status' in o and ('content_url' in o or o.get('status') != 'completed'):
                gen[o['id']] = (o['status'], o.get('content_url'))
            for v in o.values(): walk(v)
        elif isinstance(o, list):
            for v in o: walk(v)
    walk(t)
    print(os.path.basename(p)[:20], {k: t[k] for k in t if k in ('all_completed', 'has_failures', 'summary')})
state = {}
for fmt, items in run.items():
    for i, it in enumerate(items, 1):
        name = f'{fmt}{i}'
        st, url = gen.get(it['gen'], ('unknown', None))
        out = os.path.join(DL, name + '.png')
        if st == 'completed' and url and not os.path.exists(out):
            r = subprocess.run(['curl', '-sS', '-m', '90', '-o', out, '-w', '%{http_code}', url], capture_output=True, text=True)
            if r.stdout.strip() != '200':
                if os.path.exists(out): os.remove(out)
                st = 'download ' + r.stdout.strip() + ' ' + r.stderr.strip()[:80]
        state[name] = st if not os.path.exists(out) else 'ok'
print(state)
json.dump({k: {'gen': it['gen'], 'session': it['session']} for k, it in ((f'{f}{i}', it) for f, items in run.items() for i, it in enumerate(items, 1))}, open(os.path.join(AI, 'gen_index.json'), 'w'), indent=1)
