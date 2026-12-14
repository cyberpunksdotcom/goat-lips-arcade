declare namespace Cloudflare {
  interface Env {
    DB?: D1Database;
    BUCKET?: R2Bucket;
    GOAT_KEY?: string;
    GOAT_DESK_EMAIL?: string;
    RESEND_API_KEY?: string;
    GOAT_ALERT_EMAIL?: string;
    GOAT_SHOP_KEY?: string;
  }
}
declare module '*?raw' {
  const source: string
  export default source
}
declare module '*.jpg?inline' {
  const image: string
  export default image
}
