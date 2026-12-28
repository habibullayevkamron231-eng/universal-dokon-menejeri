package uz.universal.dokonmenejeri;

import android.content.ActivityNotFoundException;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.provider.MediaStore;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import android.widget.Toast;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;

/**
 * JavaScript va Android o'rtasidagi ko'prik: PDF chek va zaxira fayllarini saqlash,
 * PDF ni ochish/chop etishga yuborish, xato sahifasidan qayta yuklash.
 */
public class WebAppInterface {
    private final MainActivity activity;
    private final WebView webView;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());

    WebAppInterface(MainActivity activity, WebView webView) {
        this.activity = activity;
        this.webView = webView;
    }

    @JavascriptInterface
    public void reload() {
        mainHandler.post(() -> {
            if (webView != null) {
                webView.loadUrl(MainActivity.APP_URL);
            }
        });
    }

    @JavascriptInterface
    public String savePdf(String fileName, String base64) {
        return saveFile(fileName, "application/pdf", base64);
    }

    @JavascriptInterface
    public String saveFile(String fileName, String mime, String base64) {
        try {
            byte[] data = Base64.decode(base64, Base64.DEFAULT);
            String name = sanitize(fileName, "fayl");
            String mimeType = (mime == null || mime.isEmpty()) ? "application/octet-stream" : mime;
            String result = writeToDownloads(name, mimeType, data);
            toast(result);
            return result;
        } catch (Exception e) {
            String msg = "Faylni saqlab bo'lmadi: " + (e.getMessage() == null ? "noma'lum xatolik" : e.getMessage());
            toast(msg);
            return msg;
        }
    }

    @JavascriptInterface
    public String openPdf(String fileName, String base64) {
        try {
            byte[] data = Base64.decode(base64, Base64.DEFAULT);
            String name = sanitize(fileName, "chek.pdf");
            if (!name.toLowerCase().endsWith(".pdf")) {
                name = name + ".pdf";
            }
            // Nusxasini Yuklamalar papkasiga ham saqlaymiz.
            try {
                writeToDownloads(name, "application/pdf", data);
            } catch (Exception ignored) {
            }
            File dir = new File(activity.getCacheDir(), "receipts");
            if (!dir.exists()) {
                dir.mkdirs();
            }
            File file = new File(dir, name);
            try (FileOutputStream out = new FileOutputStream(file)) {
                out.write(data);
            }
            Uri uri = new Uri.Builder()
                    .scheme("content")
                    .authority("uz.universal.dokonmenejeri.pdfprovider")
                    .appendPath(name)
                    .build();
            Intent intent = new Intent(Intent.ACTION_VIEW);
            intent.setDataAndType(uri, "application/pdf");
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            try {
                activity.startActivity(Intent.createChooser(intent, "Chekni ochish yoki chop etish"));
                toast("Chek ochildi. Chop etish uchun printer belgisini bosing.");
            } catch (ActivityNotFoundException e) {
                toast("PDF ochadigan dastur topilmadi. Fayl Yuklamalar/UniversalDokon papkasida.");
            }
            return "Chek tayyor.";
        } catch (Exception e) {
            String msg = "Chekni ochib bo'lmadi: " + (e.getMessage() == null ? "noma'lum xatolik" : e.getMessage());
            toast(msg);
            return msg;
        }
    }

    private String writeToDownloads(String name, String mime, byte[] data) throws Exception {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            ContentValues values = new ContentValues();
            values.put(MediaStore.Downloads.DISPLAY_NAME, name);
            values.put(MediaStore.Downloads.MIME_TYPE, mime);
            values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/UniversalDokon");
            values.put(MediaStore.Downloads.IS_PENDING, 1);
            Uri uri = activity.getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
            if (uri == null) {
                throw new Exception("Yuklamalar papkasiga yozib bo'lmadi.");
            }
            try (OutputStream out = activity.getContentResolver().openOutputStream(uri)) {
                if (out == null) {
                    throw new Exception("Fayl oqimini ochib bo'lmadi.");
                }
                out.write(data);
                out.flush();
            }
            values.clear();
            values.put(MediaStore.Downloads.IS_PENDING, 0);
            activity.getContentResolver().update(uri, values, null, null);
            return "Saqlandi: Yuklamalar/UniversalDokon/" + name;
        }

        File baseDir = null;
        try {
            baseDir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
        } catch (Exception ignored) {
        }
        File dir = baseDir == null ? null : new File(baseDir, "UniversalDokon");
        if (dir == null || !(dir.exists() || dir.mkdirs())) {
            // Ruxsat bo'lmasa ilovaning o'z papkasiga saqlaymiz.
            File ext = activity.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
            if (ext == null) {
                ext = activity.getFilesDir();
            }
            dir = new File(ext, "UniversalDokon");
            if (!dir.exists()) {
                dir.mkdirs();
            }
            File file = new File(dir, name);
            try (FileOutputStream out = new FileOutputStream(file)) {
                out.write(data);
            }
            return "Saqlandi: " + file.getAbsolutePath();
        }
        File file = new File(dir, name);
        try (FileOutputStream out = new FileOutputStream(file)) {
            out.write(data);
        }
        return "Saqlandi: Yuklamalar/UniversalDokon/" + name;
    }

    private static String sanitize(String name, String fallback) {
        String value = name == null ? "" : name.trim();
        value = value.replaceAll("[^A-Za-z0-9._-]", "_");
        value = value.replaceAll("^\\.+", "");
        if (value.isEmpty()) {
            value = fallback;
        }
        if (value.length() > 120) {
            value = value.substring(value.length() - 120);
        }
        return value;
    }

    private void toast(String text) {
        mainHandler.post(() -> Toast.makeText(activity, text, Toast.LENGTH_LONG).show());
    }
}
