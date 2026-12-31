package br.marcelo.compras;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import java.io.File;
import java.io.FileNotFoundException;

/** Entrega o APK baixado para o instalador do Android (sem depender de bibliotecas extras). */
public class ApkProvider extends ContentProvider {
    static File apkFile(android.content.Context c) { return new File(new File(c.getCacheDir(), "updates"), "compras.apk"); }
    static File photoFile(android.content.Context c) { File d = new File(c.getCacheDir(), "camera"); d.mkdirs(); return new File(d, "foto.jpg"); }
    /** Arquivo que a pessoa mandou compartilhar. O nome vem limpo: só o último pedaço, sem pastas. */
    static File exportado(android.content.Context c, String nome) { File d = new File(c.getCacheDir(), "exportar"); d.mkdirs(); return new File(d, new File(nome).getName().replaceAll("[^A-Za-z0-9._-]", "_")); }
    private static boolean deExportar(Uri uri) { return uri.getPathSegments().size() == 2 && "exportar".equals(uri.getPathSegments().get(0)); }
    static String tipo(String nome) { return nome.endsWith(".xlsx") ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" : nome.endsWith(".html") ? "text/html" : nome.endsWith(".json") ? "application/json" : "text/plain"; }
    private File fileFor(Uri uri) { return deExportar(uri) ? exportado(getContext(), uri.getLastPathSegment()) : "foto.jpg".equals(uri.getLastPathSegment()) ? photoFile(getContext()) : apkFile(getContext()); }

    @Override public boolean onCreate() { return true; }
    @Override public String getType(Uri uri) { return deExportar(uri) ? tipo(uri.getLastPathSegment()) : "foto.jpg".equals(uri.getLastPathSegment()) ? "image/jpeg" : "application/vnd.android.package-archive"; }

    @Override
    public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
        boolean write = mode != null && mode.contains("w") && !deExportar(uri);   // a câmera grava a foto aqui
        return ParcelFileDescriptor.open(fileFor(uri), write
                ? ParcelFileDescriptor.MODE_WRITE_ONLY | ParcelFileDescriptor.MODE_CREATE | ParcelFileDescriptor.MODE_TRUNCATE
                : ParcelFileDescriptor.MODE_READ_ONLY);
    }

    @Override
    public Cursor query(Uri uri, String[] proj, String sel, String[] args, String sort) {
        File f = fileFor(uri);
        MatrixCursor c = new MatrixCursor(new String[]{OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE});
        c.addRow(new Object[]{f.getName(), f.length()});
        return c;
    }

    @Override public Uri insert(Uri uri, ContentValues v) { return null; }
    @Override public int delete(Uri uri, String s, String[] a) { return 0; }
    @Override public int update(Uri uri, ContentValues v, String s, String[] a) { return 0; }
}
