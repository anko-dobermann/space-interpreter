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
 *     Cross-Origin-Embedder-Policy: require-corp
 *     Cross-Origin-Resource-Policy: cross-origin
 *   を付けて返します。初回アクセス時はページ側が登録後に1回だけ
 *   自動で再読み込みし、その再読み込み分からヘッダが付くので
 *   crossOriginIsolated が有効になります。
 *
 * COEP に credentialless ではなく require-corp を使う理由（2026-12-26 改訂）：
 *   初版は credentialless で配信したが、PC Chrome 実機で
 *   crossOriginIsolated が有効にならなかった。定番実装
 *   gzuidhof/coi-serviceworker にも「credentialless が失敗したら
 *   require-corp へ落とす」degrade 機構があり、credentialless 経由の
 *   分離が成立しない環境があることが知られている。Moonshine 公式
 *   README の指定も require-corp である。
 *   require-corp でもこのページの外部取得は通る：
 *     - jsDelivr（ライブラリ・WASM）：CORS 取得で
 *       Access-Control-Allow-Origin: * と
 *       Cross-Origin-Resource-Policy: cross-origin の両方あり
 *     - download.moonshine.ai（モデル）：CORS 取得で ACAO: * あり
 *       （require-corp 下でも CORS モードの取得は CORP なしで通る）
 *     - MyMemory API：CORS 取得で ACAO: * あり
 *   いずれも 2026-12-26 にヘッダを実取得して確認済み。
 *   CORP: cross-origin を全レスポンスに付けるのは、同一オリジンの
 *   リソースが require-corp 下でブロックされないようにするため
 *   （gzuidhof 実装の require-corp 時と同じ）。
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
        headers.set("Cross-Origin-Embedder-Policy", "require-corp");
        headers.set("Cross-Origin-Resource-Policy", "cross-origin");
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
