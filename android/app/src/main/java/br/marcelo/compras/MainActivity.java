package br.marcelo.compras;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.provider.Settings;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import org.json.JSONObject;

/**
 * App Android do Compras do Apê, no mesmo modelo do Academia e do Finanças:
 * as telas vêm do GitHub Pages (atualizam sem reinstalar), o login com Google é pela janela nativa
 * e o próprio app baixa e instala as novas versões publicadas nas Releases do comprasapeapp.
 * A parte nativa também abre a câmera e fala com as APIs das lojas (que barram pedidos vindos de uma página).
 */
public class MainActivity extends Activity {
    static final String BASE = "https://marcelom1.github.io/comprasapeapp/";
    private static final int PICK_FILE = 1, SAVE_FILE = 2, TAKE_PHOTO = 3, GOOGLE = 4;
    private int BG;

    private WebView web;
    private android.widget.FrameLayout root;
    private android.widget.LinearLayout rescue;     // tela de recuperação (quando o app não abre)
    private ValueCallback<Uri[]> fileCallback;
    private byte[] pendingSave;                     // texto do arquivo esperando o usuário escolher onde salvar
    private boolean pageReady, jsReady;
    private final android.os.Handler ui = new android.os.Handler(android.os.Looper.getMainLooper());
    private final Runnable watchdog = () -> { if (!jsReady) showRescue(); };

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        BG = getColor(R.color.fundo);
        night = (getResources().getConfiguration().uiMode & android.content.res.Configuration.UI_MODE_NIGHT_MASK) == android.content.res.Configuration.UI_MODE_NIGHT_YES;
        getWindow().getDecorView().setBackgroundColor(BG);
        root = new android.widget.FrameLayout(this);
        root.setBackgroundColor(BG);
        setContentView(root);
        createWeb();
        // depois de instalar um APK novo, começa com o cache das telas limpo (uma vez)
        android.content.SharedPreferences pr = getSharedPreferences("app", MODE_PRIVATE);
        if (!version().equals(pr.getString("ver", ""))) {
            try { web.clearCache(true); } catch (Exception ignored) { }
            pr.edit().putString("ver", version()).apply();
        }
        if (saved == null) receber(getIntent());
        load(BASE);
    }

    /** Link que outro app mandou por "Compartilhar"; a página busca em compartilhado(). */
    private volatile String recebido;
    private void receber(Intent i) {
        if (i == null || !Intent.ACTION_SEND.equals(i.getAction()) || (i.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return;
        CharSequence t = i.getCharSequenceExtra(Intent.EXTRA_TEXT);
        if (t != null && t.length() > 0) recebido = t.length() > 2000 ? t.subSequence(0, 2000).toString() : t.toString();
    }
    @Override
    protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        setIntent(i); receber(i);
        if (recebido != null && jsReady) js("window.onCompartilhado && onCompartilhado()");
    }

    private boolean night;
    private long pausedAt = 0;
    private volatile boolean aberto;
    @Override
    protected void onStop() { super.onStop(); aberto = false; }
    @Override
    protected void onDestroy() { TrabalhoService.parar(this); super.onDestroy(); }
    @Override
    protected void onPause() { super.onPause(); pausedAt = System.currentTimeMillis(); }

    /** Carrega a página e arma o detector de travamento (12s sem a página dizer "estou pronta"). */
    private void load(String url) {
        jsReady = false; pageReady = false;
        ui.removeCallbacks(watchdog);
        ui.postDelayed(watchdog, 12_000);
        web.loadUrl(url);
    }

    private void createWeb() {
        if (web != null) { root.removeView(web); try { web.destroy(); } catch (Exception ignored) { } }
        web = new WebView(this);
        web.setBackgroundColor(BG);
        root.addView(web, 0, new android.widget.FrameLayout.LayoutParams(-1, -1));

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        s.setUserAgentString(s.getUserAgentString() + " ComprasAndroid/" + version());
        web.addJavascriptInterface(new Bridge(), "Android");

        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest req) {
                String url = req.getUrl().toString();
                if (url.startsWith(BASE) || url.contains(".firebaseapp.com/")) return false;
                try { startActivity(new Intent(Intent.ACTION_VIEW, req.getUrl())); } catch (Exception ignored) { }
                return true;  // links de fora abrem no navegador
            }
            @Override
            public void onPageFinished(WebView v, String url) { pageReady = true; }
            @Override  // a parte que desenha as telas morreu: recria em vez de ficar congelado
            public boolean onRenderProcessGone(WebView v, android.webkit.RenderProcessGoneDetail d) {
                ui.post(() -> { createWeb(); load(BASE); });
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override  // fotos: "Tirar foto" abre a câmera direto; "Escolher da galeria" abre as imagens
            public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams params) {
                if (fileCallback != null) fileCallback.onReceiveValue(null);
                fileCallback = cb;
                if (params.isCaptureEnabled()) {
                    try {
                        ApkProvider.photoFile(MainActivity.this).delete();
                        Uri out = Uri.parse("content://" + getPackageName() + ".apk/foto.jpg");
                        Intent cam = new Intent(android.provider.MediaStore.ACTION_IMAGE_CAPTURE)
                                .putExtra(android.provider.MediaStore.EXTRA_OUTPUT, out)
                                .addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
                        cam.setClipData(android.content.ClipData.newRawUri("foto", out));
                        startActivityForResult(cam, TAKE_PHOTO);
                        return true;
                    } catch (Exception e) { /* sem app de câmera: cai na galeria */ }
                }
                Intent i = new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("image/*");
                try { startActivityForResult(Intent.createChooser(i, "Escolha a foto"), PICK_FILE); }
                catch (Exception e) { fileCallback = null; return false; }
                return true;
            }
        });
    }

    /* ---------- recuperação ---------- */
    private void showRescue() {
        if (rescue != null) { rescue.setVisibility(android.view.View.VISIBLE); return; }
        rescue = new android.widget.LinearLayout(this);
        rescue.setOrientation(android.widget.LinearLayout.VERTICAL);
        rescue.setGravity(android.view.Gravity.CENTER);
        rescue.setBackgroundColor(BG);
        int pad = (int) (28 * getResources().getDisplayMetrics().density);
        rescue.setPadding(pad, pad, pad, pad);
        android.widget.TextView t = new android.widget.TextView(this);
        t.setText("O app está demorando para abrir");
        t.setTextColor((night ? 0xFFE4EFEC : 0xFF12343B)); t.setTextSize(20); t.setGravity(android.view.Gravity.CENTER);
        android.widget.TextView d = new android.widget.TextView(this);
        d.setText("\nConfira a internet e tente de novo. Se não resolver, toque em Reparar: limpa a cópia guardada das telas. A sua lista fica salva no Firebase.\n");
        d.setTextColor((night ? 0xFF9DB8B8 : 0xFF51696E)); d.setTextSize(15); d.setGravity(android.view.Gravity.CENTER);
        rescue.addView(t); rescue.addView(d);
        rescue.addView(button("Tentar de novo", v -> { rescue.setVisibility(android.view.View.GONE); load(BASE); }));
        rescue.addView(button("Reparar app", v -> repair()));
        rescue.addView(button("Abrir no navegador", v -> { try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(BASE))); } catch (Exception ignored) { } }));
        root.addView(rescue, new android.widget.FrameLayout.LayoutParams(-1, -1));
    }

    private android.widget.Button button(String label, android.view.View.OnClickListener l) {
        android.widget.Button b = new android.widget.Button(this);
        b.setText(label); b.setAllCaps(false); b.setOnClickListener(l);
        android.widget.LinearLayout.LayoutParams lp = new android.widget.LinearLayout.LayoutParams(-1, -2);
        lp.topMargin = (int) (10 * getResources().getDisplayMetrics().density);
        b.setLayoutParams(lp);
        return b;
    }

    /** Limpa o cache das telas e o service worker, e carrega de novo. */
    private void repair() {
        if (rescue != null) rescue.setVisibility(android.view.View.GONE);
        createWeb();
        try { web.clearCache(true); } catch (Exception ignored) { }
        ui.postDelayed(() -> load(BASE + "?repair=1"), 600);
    }

    private String version() {
        try { return getPackageManager().getPackageInfo(getPackageName(), 0).versionName; } catch (Exception e) { return "?"; }
    }

    @Override
    protected void onResume() {
        super.onResume();
        aberto = true; TrabalhoService.limparResultado(this);
        // mais de 30 min em segundo plano: recarrega para pegar a versão nova das telas
        if (pageReady && !TrabalhoService.trabalhando() && pausedAt > 0 && System.currentTimeMillis() - pausedAt > 30 * 60_000L) { load(BASE); return; }
        if (pageReady) web.evaluateJavascript("window.onAndroidResume && onAndroidResume()", null);
    }

    @Override
    public void onBackPressed() {
        if (pageReady) web.evaluateJavascript("window.onAndroidBack ? onAndroidBack() : false", v -> {
            if (!"true".equals(v)) { if (web.canGoBack()) web.goBack(); else finish(); }
        });
        else super.onBackPressed();
    }

    @Override
    protected void onActivityResult(int req, int res, Intent data) {
        super.onActivityResult(req, res, data);
        if (req == TAKE_PHOTO && fileCallback != null) {
            java.io.File f = ApkProvider.photoFile(this);
            Uri[] foto = (res == RESULT_OK && f.exists() && f.length() > 0) ? new Uri[]{Uri.parse("content://" + getPackageName() + ".apk/foto.jpg")} : null;
            fileCallback.onReceiveValue(foto);
            fileCallback = null;
            return;
        }
        if (req == GOOGLE) { respostaClassica(data); return; }
        if (req == SAVE_FILE) {
            byte[] text = pendingSave; pendingSave = null;
            boolean ok = false;
            if (res == RESULT_OK && data != null && data.getData() != null && text != null) {
                try (OutputStream out = getContentResolver().openOutputStream(data.getData())) {
                    out.write(text); ok = true;
                } catch (Exception e) { ok = false; }
            }
            js("window.onFileSaved && onFileSaved(" + (ok ? "true" : (res == RESULT_OK ? "false" : "null")) + ")");
            return;
        }
        if (req == PICK_FILE && fileCallback != null) {
            Uri[] result = (res == RESULT_OK && data != null && data.getData() != null) ? new Uri[]{data.getData()} : null;
            fileCallback.onReceiveValue(result);
            fileCallback = null;
        }
    }

    void js(String code) { runOnUiThread(() -> web.evaluateJavascript(code, null)); }

    /** "Salvar como" do Android (Downloads, Drive...): o WebView não salva downloads sozinho. */
    void saveFile(String name, String text) { salvar(name, text.getBytes(java.nio.charset.StandardCharsets.UTF_8)); }
    private void salvar(String name, byte[] text) {
        runOnUiThread(() -> {
            pendingSave = text;
            Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                    .setType(ApkProvider.tipo(name)).putExtra(Intent.EXTRA_TITLE, name);
            try { startActivityForResult(i, SAVE_FILE); }
            catch (Exception e) { pendingSave = null; js("window.onFileSaved && onFileSaved(false)"); }
        });
    }

    /** Abre o "Compartilhar" do Android com o arquivo (ou só o texto), para mandar no WhatsApp, no e-mail, no Drive... */
    private void compartilhar(String nome, byte[] dados, String texto) {
        try {
            Intent i = new Intent(Intent.ACTION_SEND);
            if (dados == null) i.setType("text/plain").putExtra(Intent.EXTRA_TEXT, texto);
            else {
                java.io.File f = ApkProvider.exportado(this, nome);
                try (OutputStream out = new java.io.FileOutputStream(f)) { out.write(dados); }
                Uri uri = Uri.parse("content://" + getPackageName() + ".apk/exportar/" + f.getName());
                i.setType(ApkProvider.tipo(f.getName())).putExtra(Intent.EXTRA_STREAM, uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                i.setClipData(android.content.ClipData.newRawUri(f.getName(), uri));
            }
            Intent c = Intent.createChooser(i, null).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            c.putExtra(Intent.EXTRA_EXCLUDE_COMPONENTS, new android.content.ComponentName[]{getComponentName()});   // o próprio app também recebe links
            startActivity(c);
        } catch (Exception e) { js("window.onFileSaved && onFileSaved(false)"); }
    }

    /** Login com Google pela janela nativa (Credential Manager). Devolve o idToken para as telas, que entram no Firebase com ele. */
    void googleSignIn(String webClientId) {
        runOnUiThread(() -> {
            if (loginErro != null) { loginClassico(webClientId, loginErro); return; }   // a primeira janela já falhou nesta sessão
            try {
                androidx.credentials.CredentialManager cm = androidx.credentials.CredentialManager.create(this);
                com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption opt =
                        new com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption.Builder(webClientId).build();
                androidx.credentials.GetCredentialRequest req = new androidx.credentials.GetCredentialRequest.Builder().addCredentialOption(opt).build();
                cm.getCredentialAsync(this, req, new CancellationSignal(), ui::post,
                        new androidx.credentials.CredentialManagerCallback<androidx.credentials.GetCredentialResponse, androidx.credentials.exceptions.GetCredentialException>() {
                    @Override public void onResult(androidx.credentials.GetCredentialResponse r) {
                        androidx.credentials.Credential c = r.getCredential();
                        if (c instanceof androidx.credentials.CustomCredential
                                && com.google.android.libraries.identity.googleid.GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL.equals(c.getType())) {
                            try {
                                String token = com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
                                        .createFrom(((androidx.credentials.CustomCredential) c).getData()).getIdToken();
                                googleResult(token, null);
                            } catch (Exception e) { googleResult(null, "Login do Google inválido: " + e.getMessage()); }
                        } else googleResult(null, "O Google devolveu um tipo de login inesperado");
                    }
                    @Override public void onError(androidx.credentials.exceptions.GetCredentialException e) {
                        boolean cancel = e instanceof androidx.credentials.exceptions.GetCredentialCancellationException;
                        String m = e.getType() + ": " + e.getMessage();
                        // "cancelado" pode ter sido a pessoa: só troca de janela na próxima tentativa
                        if (cancel) { loginErro = m; googleResult(null, "cancelado: " + e.getMessage()); } else loginClassico(webClientId, m);
                    }
                });
            } catch (Throwable e) { loginClassico(webClientId, e.toString()); }
        });
    }
    private String loginErro;                       // por que a primeira janela falhou
    /** Segundo caminho: a janela clássica do Google Play Services. A resposta chega em onActivityResult. */
    @SuppressWarnings("deprecation")
    private void loginClassico(String webClientId, String motivo) {
        loginErro = motivo;
        try {
            com.google.android.gms.auth.api.signin.GoogleSignInClient g = com.google.android.gms.auth.api.signin.GoogleSignIn.getClient(this,
                    new com.google.android.gms.auth.api.signin.GoogleSignInOptions.Builder(com.google.android.gms.auth.api.signin.GoogleSignInOptions.DEFAULT_SIGN_IN)
                            .requestIdToken(webClientId).requestEmail().build());
            // sai antes, para sempre perguntar qual conta usar
            g.signOut().addOnCompleteListener(this, t -> {
                try { startActivityForResult(g.getSignInIntent(), GOOGLE); } catch (Throwable e) { googleResult(null, motivo + " | " + e); }
            });
        } catch (Throwable e) { googleResult(null, motivo + " | " + e); }
    }
    @SuppressWarnings("deprecation")
    private void respostaClassica(Intent data) {
        try {
            String token = com.google.android.gms.auth.api.signin.GoogleSignIn.getSignedInAccountFromIntent(data)
                    .getResult(com.google.android.gms.common.api.ApiException.class).getIdToken();
            googleResult(token, token == null ? "google sem token | " + loginErro : null);
        } catch (com.google.android.gms.common.api.ApiException e) {
            googleResult(null, (e.getStatusCode() == 12501 ? "cancelado: " : "") + "google " + e.getStatusCode() + " | " + loginErro);
        } catch (Throwable e) { googleResult(null, e + " | " + loginErro); }
    }
    private void googleResult(String token, String err) {
        js("window.onGoogleToken && onGoogleToken(" + (token == null ? "null" : JSONObject.quote(token)) + ", " + (err == null ? "null" : JSONObject.quote(err)) + ")");
    }

    /** Baixa o APK novo do Release (o comprasapeapp é público) e abre o instalador do Android. */
    private void doUpdate(String assetUrl) {
        HttpURLConnection c = null;
        try {
            c = (HttpURLConnection) new URL(assetUrl).openConnection();
            c.setInstanceFollowRedirects(false);
            c.setRequestProperty("Accept", "application/octet-stream");
            c.setRequestProperty("X-GitHub-Api-Version", "2022-11-28");
            int code = c.getResponseCode();
            if (code >= 300 && code < 400) {            // o GitHub redireciona para o arquivo
                String loc = c.getHeaderField("Location");
                c.disconnect();
                c = (HttpURLConnection) new URL(loc).openConnection();
                code = c.getResponseCode();
            }
            if (code != 200) throw new Exception("HTTP " + code);
            long total = c.getContentLengthLong();

            java.io.File f = ApkProvider.apkFile(this);
            f.getParentFile().mkdirs();
            try (InputStream in = c.getInputStream(); OutputStream out = new java.io.FileOutputStream(f)) {
                byte[] buf = new byte[65536]; long done = 0; int n, last = -1;
                while ((n = in.read(buf)) > 0) {
                    out.write(buf, 0, n); done += n;
                    if (total > 0) { int p = (int) (done * 99 / total); if (p != last) { last = p; js("window.onUpdateProgress && onUpdateProgress(" + p + ")"); } }
                }
            }
            Uri uri = Uri.parse("content://" + getPackageName() + ".apk/ComprasDoApe.apk");
            Intent install = new Intent(Intent.ACTION_VIEW)
                    .setDataAndType(uri, "application/vnd.android.package-archive")
                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            runOnUiThread(() -> startActivity(install));
            js("window.onUpdateProgress && onUpdateProgress(100)");
        } catch (Exception e) {
            String m = e.getMessage() == null ? e.toString() : e.getMessage();
            js("window.onUpdateError && onUpdateError(" + JSONObject.quote(m) + ")");
        } finally {
            if (c != null) c.disconnect();
        }
    }

    private final java.util.concurrent.ExecutorService pool = java.util.concurrent.Executors.newFixedThreadPool(4);
    // só as lojas usadas em js/precos.js e js/lojas.js
    private static final java.util.List<String> LOJAS = java.util.Arrays.asList("api.mercadolibre.com", "open-api.affiliate.shopee.com.br", "serpapi.com",
        "www.americanas.com.br", "www.telhanorte.com.br", "www.compracerta.com.br", "www.brastemp.com.br", "www.consul.com.br", "loja.electrolux.com.br",
        "www.obramax.com.br", "www.webcontinental.com.br", "www.lojasmm.com", "www.oster.com.br", "www.cadence.com.br", "www.karsten.com.br",
        "www.precolandia.com.br", "www.samsclub.com.br", "www.casatema.com.br", "www.zonacriativa.com.br", "www.docol.com.br", "www.altenburg.com.br", "www.dohler.com.br", "www.teka.com.br", "www.trussardi.com.br",
        "loja.panasonic.com.br", "www.elgin.com.br", "loja.esmaltec.com.br", "www.kitchenaid.com.br", "www.walita.com.br", "www.multilaser.com.br", "loja.wap.ind.br");

    /** Endereço público da internet: nada de rede de casa nem do próprio aparelho. */
    private static boolean publico(String host) throws Exception {
        for (java.net.InetAddress a : java.net.InetAddress.getAllByName(host)) {
            byte[] b = a.getAddress();
            if (a.isAnyLocalAddress() || a.isLoopbackAddress() || a.isLinkLocalAddress() || a.isSiteLocalAddress() || a.isMulticastAddress()) return false;
            if (b.length == 16 && (b[0] & 0xfe) == 0xfc) return false;                          // IPv6 de rede interna
            if (b.length == 4 && (b[0] & 0xff) == 100 && (b[1] & 0xc0) == 64) return false;     // rede da operadora
        }
        return true;
    }

    /** pagina = link que a pessoa escolheu: qualquer site público, só leitura (GET, sem corpo, sem cookies). */
    private void pedir(String id, String json, boolean pagina) {
        int status = 0; String texto = ""; HttpURLConnection c = null;
        try {
            JSONObject p = new JSONObject(json);
            URL u = new URL(p.getString("url"));
            if (!"https".equals(u.getProtocol()) || !(pagina ? u.getPort() == -1 && publico(u.getHost()) : LOJAS.contains(u.getHost()))) throw new Exception("endereço não permitido");
            c = (HttpURLConnection) u.openConnection();
            c.setInstanceFollowRedirects(false);
            c.setConnectTimeout(15_000); c.setReadTimeout(30_000);
            c.setRequestMethod(pagina ? "GET" : p.optString("method", "GET"));
            JSONObject h = p.optJSONObject("headers");
            if (h != null) for (java.util.Iterator<String> k = h.keys(); k.hasNext(); ) { String n = k.next(); c.setRequestProperty(n, h.getString(n)); }
            if (!pagina && !p.isNull("body")) {
                c.setDoOutput(true);
                try (OutputStream out = c.getOutputStream()) { out.write(p.getString("body").getBytes(java.nio.charset.StandardCharsets.UTF_8)); }
            }
            status = c.getResponseCode();
            // mudou de endereço: devolve para onde, e a página decide se segue
            if (status >= 300 && status < 400) texto = String.valueOf(c.getHeaderField("Location"));
            InputStream in = status >= 300 && status < 400 ? null : status >= 400 ? c.getErrorStream() : c.getInputStream();
            if (in != null) {
                java.io.ByteArrayOutputStream b = new java.io.ByteArrayOutputStream(); byte[] buf = new byte[16384]; int n;
                while ((n = in.read(buf)) > 0 && b.size() < 4_000_000) b.write(buf, 0, n);
                in.close();
                String tipo = String.valueOf(c.getContentType()).toLowerCase(java.util.Locale.ROOT);
                texto = b.toString(tipo.contains("iso-8859-1") || tipo.contains("windows-1252") ? "windows-1252" : "UTF-8");
            }
        } catch (Exception e) { status = 0; texto = ""; }
        finally { if (c != null) c.disconnect(); }
        js("window.onHttp && onHttp(" + JSONObject.quote(id) + ", " + status + ", " + JSONObject.quote(texto) + ")");
    }

    /** Foto de um anúncio, em data URL, para a IA comparar com a do item. Só imagem pequena de site público. */
    private void imagem(String id, String url) {
        int status = 0; String texto = ""; HttpURLConnection c = null;
        try {
            URL u = new URL(url);
            if (!"https".equals(u.getProtocol()) || u.getPort() != -1 || !publico(u.getHost())) throw new Exception("endereço não permitido");
            c = (HttpURLConnection) u.openConnection();
            c.setInstanceFollowRedirects(false);
            c.setConnectTimeout(10_000); c.setReadTimeout(15_000);
            c.setRequestProperty("Accept", "image/webp,image/jpeg,image/png");
            String tipo = String.valueOf(c.getContentType()).toLowerCase(java.util.Locale.ROOT).split(";")[0].trim();
            if (c.getResponseCode() == 200 && (tipo.equals("image/jpeg") || tipo.equals("image/png") || tipo.equals("image/webp"))) {
                java.io.ByteArrayOutputStream b = new java.io.ByteArrayOutputStream(); byte[] buf = new byte[16384]; int n;
                try (InputStream in = c.getInputStream()) { while ((n = in.read(buf)) > 0 && b.size() < 1_500_000) b.write(buf, 0, n); }
                if (b.size() > 0 && b.size() < 1_500_000) { status = 200; texto = "data:" + tipo + ";base64," + android.util.Base64.encodeToString(b.toByteArray(), android.util.Base64.NO_WRAP); }
            }
        } catch (Exception e) { status = 0; texto = ""; }
        finally { if (c != null) c.disconnect(); }
        js("window.onHttp && onHttp(" + JSONObject.quote(id) + ", " + status + ", " + JSONObject.quote(texto) + ")");
    }

    /** Android 13 em diante: pergunta uma vez. Sem a permissão a busca continua do mesmo jeito, só não aparece a notificação. */
    private void pedirNotificacao() {
        if (Build.VERSION.SDK_INT < 33 || !aberto || checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) == android.content.pm.PackageManager.PERMISSION_GRANTED) return;
        android.content.SharedPreferences pr = getSharedPreferences("app", MODE_PRIVATE);
        if (pr.getBoolean("notif", false)) return;
        pr.edit().putBoolean("notif", true).apply();
        requestPermissions(new String[]{android.Manifest.permission.POST_NOTIFICATIONS}, 5);
    }

    /** Funções que a página chama via window.Android */
    class Bridge {
        @JavascriptInterface public void ready() {
            ui.post(() -> { jsReady = true; ui.removeCallbacks(watchdog); if (rescue != null) rescue.setVisibility(android.view.View.GONE); });
        }
        @JavascriptInterface public String version() { return MainActivity.this.version(); }
        /** Pedido às APIs das lojas. A resposta volta em onHttp(id, status, texto); status 0 = sem resposta. */
        @JavascriptInterface public void http(String id, String json) { pool.execute(() -> pedir(id, json, false)); }
        /** Lê a página de um link que a pessoa mandou acompanhar. Em 3xx, o texto é o novo endereço. */
        @JavascriptInterface public void pagina(String id, String json) { pool.execute(() -> pedir(id, json, true)); }
        /** Baixa a foto de um anúncio. A resposta volta em onHttp(id, 200, data URL); status 0 = não deu. */
        @JavascriptInterface public void imagem(String id, String url) { pool.execute(() -> MainActivity.this.imagem(id, url)); }
        /** Endereços que esta versão aceita em http(), para as telas não pedirem loja que ela ainda não conhece. */
        @JavascriptInterface public String lojas() { return android.text.TextUtils.join(",", LOJAS); }
        /** O que a página está fazendo ("Preços, 2 de 9"); vazio quando termina. Enquanto houver texto, o app continua fora da tela. */
        @JavascriptInterface public void trabalho(String texto) {
            ui.post(() -> { if (!texto.isEmpty()) pedirNotificacao(); TrabalhoService.andamento(MainActivity.this, texto); });
        }
        /** O Android aceitou manter o app trabalhando? Ele pode recusar, e aí a página espera voltar para a tela. */
        @JavascriptInterface public boolean ativo() { return TrabalhoService.trabalhando(); }
        /** Resultado para mostrar em notificação. Com o app na tela não faz nada: a página já avisou. */
        @JavascriptInterface public void notificar(String texto) { if (!aberto) ui.post(() -> TrabalhoService.resultado(MainActivity.this, texto)); }
        @JavascriptInterface public String compartilhado() { String t = recebido; recebido = null; return t == null ? "" : t; }
        @JavascriptInterface public void saveFile(String name, String text) { MainActivity.this.saveFile(name, text); }
        /** Arquivo da exportação, em base64: compartilhar com outro app ou guardar no celular. */
        @JavascriptInterface public void enviarArquivo(String nome, String b64) { byte[] d = android.util.Base64.decode(b64, android.util.Base64.DEFAULT); ui.post(() -> compartilhar(nome, d, null)); }
        @JavascriptInterface public void salvarArquivo(String nome, String b64) { byte[] d = android.util.Base64.decode(b64, android.util.Base64.DEFAULT); ui.post(() -> salvar(nome, d)); }
        @JavascriptInterface public void enviarTexto(String texto) { ui.post(() -> compartilhar(null, null, texto)); }
        @JavascriptInterface public void googleSignIn(String webClientId) { MainActivity.this.googleSignIn(webClientId); }
        @JavascriptInterface public boolean canInstall() {
            return Build.VERSION.SDK_INT < 26 || getPackageManager().canRequestPackageInstalls();
        }
        @JavascriptInterface public void openInstallPermission() {
            runOnUiThread(() -> {
                try { startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getPackageName()))); }
                catch (Exception e) { startActivity(new Intent(Settings.ACTION_SETTINGS)); }
            });
        }
        @JavascriptInterface public void installUpdate(String assetUrl) {
            if (assetUrl.startsWith("https://api.github.com/repos/marcelom1/comprasapeapp/")) new Thread(() -> doUpdate(assetUrl)).start();
        }
    }
}
