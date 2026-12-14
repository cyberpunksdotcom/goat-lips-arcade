import { play } from '../arcade/home.mjs'
import shell from '../build/arcade/shell.mjs'
export default { fetch: request => play(request, shell) }
