declare namespace Cloudflare {
  interface Env {
    DB?: D1Database;
    BUCKET?: R2Bucket;
    GOAT_KEY?: string;
    GOAT_DESK_EMAIL?: string;
  }
}
declare module '*?raw' {
  const source: string
  export default source
}
