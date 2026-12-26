/*
 * coi-serviceworker.js
 *
 * GitHub Pages のようにレスポンスヘッダを設定できない配信先でも
 * cross-origin isolation（SharedArrayBuffer が使える状態）を有効にするための
 * サービスワーカーです。Moonshine 試作ページ（moonshine-test.html）と同じ
 * フォルダに置いてください。ページ側が相対パスで登録します。
 *
 * 仕組み：
 *   このサービスワーカーがページの通信を中継し、すべてのレスポンスに
 *     Cross-Origin-Opener-Policy: same-origin
 *     Cross-Origin-Embedder-Policy: credentialless
 *   を付けて返します。初回アクセス時はページ側が登録後に1回だけ
 *   自動で再読み込みし、その再読み込み分からヘッダが付くので
 *   crossOriginIsolated が有効になります。
 *
 * COEP に require-corp ではなく credentialless を使う理由：
 *   jsDelivr（ライブラリ・WASM）と download.moonshine.ai（モデル）は
 *   どちらも Access-Control-Allow-Origin: * を返すため、CORS 経由の
 *   取得はそのまま通ります。credentialless は CORS を使わない
 *   リクエストを資格情報なしで送る方式なので、CORP ヘッダのない
 *   外部リソース（download.moonshine.ai には CORP がありません）でも
 *   ブロックされません。2026-12-26 に両CDNのヘッダを実取得して確認済み。
 */

self.addEventListener("install", () => {
  // 新しい版が来たら待たずに有効化する
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  // 開いているページをすぐ制御下に入れる
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;

  // キャッシュのみ指定の同一オリジンリクエストは素通しする
  // （ブラウザが例外を投げる組み合わせを避ける定番のガード）
  if (request.cache === "only-if-cached" && request.mode !== "same-origin") {
    return;
  }

  event.respondWith(
    fetch(request)
      .then((response) => {
        // opaque レスポンス（no-cors の外部リソース等）は中身を触れないのでそのまま返す
        if (response.status === 0) {
          return response;
        }
        const headers = new Headers(response.headers);
        headers.set("Cross-Origin-Opener-Policy", "same-origin");
        headers.set("Cross-Origin-Embedder-Policy", "credentialless");
        return new Response(response.body, {
          status: response.status,
          statusText: response.statusText,
          headers: headers,
        });
      })
      .catch((error) => {
        // ネットワーク失敗時はそのまま失敗として返す（握りつぶさない）
        throw error;
      })
  );
});
