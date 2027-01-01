package com.legeros.app;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.DashPathEffect;
import android.graphics.LinearGradient;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.RectF;
import android.graphics.Shader;
import android.graphics.Typeface;

import androidx.core.content.res.ResourcesCompat;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.TimeZone;

/** Draws a widget with the app's own colours and fonts (globals.css, dark theme). All sizes are in dp. */
final class VerilWidgetRenderer {
    enum Kind { TODAY, CYCLE, PORTFOLIO }

    static final class Result {
        Bitmap bitmap;
        String description = "Veril";
        boolean addButton;
        boolean addAtTop;
    }

    private static final int BACKGROUND = 0xFF121216;
    private static final int BORDER = 0x14FFFFFF;
    private static final int WELL = 0xFF0C0C0F;
    private static final int TEXT = 0xFFFAFAFA;
    private static final int MUTED = 0xFFA1A1AA;
    private static final int FAINT = 0xFF71717A;
    private static final int GAIN = 0xFF10B981;
    private static final int LOSS = 0xFFEF4444;
    private static final int PENDING = 0xFFF59E0B;
    private static final float PAD = 16;

    private final Canvas canvas;
    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.SUBPIXEL_TEXT_FLAG);
    private final Typeface sans, sansBold, mono, monoBold;
    private final float width, height;

    private VerilWidgetRenderer(Context context, Canvas canvas, float width, float height) {
        this.canvas = canvas;
        this.width = width;
        this.height = height;
        sans = ResourcesCompat.getFont(context, R.font.geist_medium);
        sansBold = ResourcesCompat.getFont(context, R.font.geist_bold);
        mono = ResourcesCompat.getFont(context, R.font.geist_mono_medium);
        monoBold = ResourcesCompat.getFont(context, R.font.geist_mono_bold);
    }

    static Result draw(Context context, Kind kind, float width, float height, boolean signedIn, String summary) {
        float density = Math.min(context.getResources().getDisplayMetrics().density, 3f);
        Result result = new Result();
        result.bitmap = Bitmap.createBitmap(Math.max(1, Math.round(width * density)), Math.max(1, Math.round(height * density)), Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(result.bitmap);
        canvas.scale(density, density);
        VerilWidgetRenderer r = new VerilWidgetRenderer(context, canvas, width, height);
        r.card();
        try {
            JSONObject data = signedIn && summary != null ? new JSONObject(summary) : null;
            if (data == null) r.message(signedIn ? "A carregar os teus números" : "Abre a Veril para entrar", result);
            else if (kind == Kind.PORTFOLIO) r.portfolio(data, result);
            else if (!data.optBoolean("hasData")) r.message("Regista o primeiro movimento", result);
            else if (kind == Kind.TODAY) r.today(data, result);
            else r.cycle(data, result);
        } catch (JSONException e) {
            r.message("Abre a Veril para atualizar", result);
        }
        return result;
    }

    private void today(JSONObject data, Result result) throws JSONException {
        String currency = data.getString("currency");
        double safe = data.getDouble("safeToday");
        int days = data.getInt("daysLeft");
        String until = days == 1 ? "falta 1 dia para o ordenado" : "faltam " + days + " dias para o ordenado";

        header("PODES HOJE", data);
        float numberY = Math.min(height * 0.5f + 8, 78);
        money(currency, safe, false, PAD, numberY, 34, width - 2 * PAD);
        text(until, PAD, numberY + 20, 12, sans, MUTED);
        if (height >= 140) {
            text("SALDO", PAD, height - PAD - 15, 9, mono, FAINT);
            text(amount(currency, data.getDouble("balance"), false), PAD, height - PAD, 13, monoBold, TEXT);
        }
        if (height >= 180) addButton(result);
        else if (width >= 150) addTopButton(result);
        result.description = "Podes gastar hoje " + amount(currency, safe, false) + ", " + until;
    }

    private void cycle(JSONObject data, Result result) throws JSONException {
        String currency = data.getString("currency");
        double balance = data.getDouble("balance");

        header("SALDO", data, 42);
        money(currency, balance, false, PAD, PAD + 40, 30, width - 2 * PAD - 44);
        addTopButton(result);

        // With no room for a chart, the figures sit at the bottom instead of leaving a gap
        boolean hasChart = height - PAD - 12 - (PAD + 98) >= 30;
        float top = hasChart ? PAD + 52 : Math.max(PAD + 52, height - PAD - 36);
        RectF strip = new RectF(PAD, top, width - PAD, top + 36);
        round(strip, 10, WELL, BORDER);
        float column = strip.width() / 3;
        double close = data.getDouble("projectedClose");
        stat("PODES HOJE", amount(currency, data.getDouble("safeToday"), false), strip.left, column, top, TEXT);
        stat("GASTO/DIA", amount(currency, data.getDouble("dailyBurn"), false), strip.left + column, column, top, TEXT);
        stat("PROJ. CLOSE", amount(currency, close, true), strip.left + 2 * column, column, top, close >= 0 ? GAIN : LOSS);

        float chartTop = top + 46;
        float chartBottom = height - PAD - 12;
        if (hasChart) {
            chart(data.getJSONArray("actual"), data.getJSONArray("forecast"), new RectF(PAD, chartTop, width - PAD, chartBottom));
            text(day(data.getLong("cycleStart")), PAD, height - PAD + 3, 9, mono, FAINT);
            right(day(data.getLong("cycleEnd")), width - PAD, height - PAD + 3, 9, mono, FAINT);
        }
        result.description = "Saldo " + amount(currency, balance, false) + ", fecho previsto " + amount(currency, close, true);
    }

    private void portfolio(JSONObject data, Result result) throws JSONException {
        JSONObject p = data.optJSONObject("portfolio");
        if (p == null) {
            message("Ainda sem posições", result);
            return;
        }
        String currency = data.getString("currency");
        double total = p.getDouble("total");
        double change = p.getDouble("change");

        header("PORTEFÓLIO", data);
        money(currency, total, false, PAD, PAD + 42, 30, width - 2 * PAD);
        String delta = amount(currency, change, true) + " (" + String.format(PT, "%+.2f%%", p.getDouble("changePct")) + ") 24h";
        text(delta, PAD, PAD + 60, 11, monoBold, change >= 0 ? GAIN : LOSS);

        float chartTop = PAD + 70;
        if (height - PAD - chartTop >= 24) {
            chart(p.getJSONArray("points"), null, new RectF(PAD, chartTop, width - PAD, height - PAD));
        }
        result.description = "Portefólio " + amount(currency, total, false) + ", " + delta;
    }

    private void card() {
        RectF bounds = new RectF(0.5f, 0.5f, width - 0.5f, height - 0.5f);
        round(bounds, 20, BACKGROUND, BORDER);
    }

    private void round(RectF bounds, float radius, int fill, int stroke) {
        paint.setShader(null);
        paint.setStyle(Paint.Style.FILL);
        paint.setColor(fill);
        canvas.drawRoundRect(bounds, radius, radius, paint);
        paint.setStyle(Paint.Style.STROKE);
        paint.setStrokeWidth(1);
        paint.setColor(stroke);
        canvas.drawRoundRect(bounds, radius, radius, paint);
        paint.setStyle(Paint.Style.FILL);
    }

    /** Label on the left, time of the figures on the right, unnamed transactions next to the label. */
    private void header(String label, JSONObject data) {
        header(label, data, 0);
    }

    private void header(String label, JSONObject data, float rightGap) {
        float end = text(label, PAD, PAD + 8, 10, mono, MUTED, 0.14f);
        int pending = data.optInt("pending");
        if (pending > 0 && width >= 260 && label.equals("SALDO")) {
            text(pending + " SEM NOME", end + 10, PAD + 8, 9, monoBold, PENDING, 0.06f);
        }
        if (width >= 260) {
            String time = new SimpleDateFormat("HH:mm", Locale.UK).format(new Date(data.optLong("updatedAt")));
            right(time, width - PAD - rightGap, PAD + 8, 9, mono, FAINT);
        }
    }

    private void stat(String label, String value, float left, float column, float top, int color) {
        center(label, left + column / 2, top + 14, 8, mono, MUTED, column - 8);
        center(value, left + column / 2, top + 28, 11, monoBold, color, column - 8);
    }

    private void message(String message, Result result) {
        text("VERIL", PAD, PAD + 8, 10, monoBold, MUTED, 0.2f);
        paint.setTypeface(sans);
        paint.setTextSize(14);
        paint.setColor(TEXT);
        paint.setLetterSpacing(0);
        float y = height / 2 + 5;
        StringBuilder line = new StringBuilder();
        for (String word : message.split(" ")) {
            if (line.length() > 0 && paint.measureText(line + " " + word) > width - 2 * PAD) {
                canvas.drawText(line.toString(), PAD, y, paint);
                y += 18;
                line.setLength(0);
            }
            if (line.length() > 0) line.append(' ');
            line.append(word);
        }
        canvas.drawText(line.toString(), PAD, y, paint);
        result.description = message;
    }

    /** The white square button of the app. */
    private void addButton(Result result) {
        drawAdd(width - PAD - 32, height - PAD - 32);
        result.addButton = true;
    }

    private void addTopButton(Result result) {
        drawAdd(width - PAD - 32, PAD - 4);
        result.addButton = true;
        result.addAtTop = true;
    }

    private void drawAdd(float left, float top) {
        paint.setStyle(Paint.Style.FILL);
        paint.setColor(0xFFFFFFFF);
        canvas.drawRoundRect(new RectF(left, top, left + 32, top + 32), 10, 10, paint);
        paint.setColor(0xFF000000);
        canvas.drawRoundRect(new RectF(left + 9, top + 15, left + 23, top + 17), 1, 1, paint);
        canvas.drawRoundRect(new RectF(left + 15, top + 9, left + 17, top + 23), 1, 1, paint);
    }

    /** Money the way the app writes it: a smaller symbol, a big whole part, small grey cents. */
    private void money(String currency, double value, boolean signed, float x, float baseline, float size, float maxWidth) {
        String full = amount(currency, value, signed);
        int symbol = full.indexOf(currency);
        int dot = full.lastIndexOf(',');
        String head = full.substring(0, symbol + currency.length());
        String whole = full.substring(symbol + currency.length(), dot);
        String cents = full.substring(dot);

        float needed = measure(head, size * 0.66f, sans) + measure(whole, size, sansBold) + measure(cents, size * 0.58f, sansBold);
        if (needed > maxWidth) size *= maxWidth / needed;

        x = text(head, x, baseline, size * 0.66f, sans, TEXT);
        x = text(whole, x + 1, baseline, size, sansBold, TEXT, -0.03f);
        text(cents, x, baseline, size * 0.58f, sansBold, MUTED);
    }

    private static final Locale PT = new Locale("pt", "PT");

    private static String amount(String currency, double value, boolean signed) {
        String sign = value < -0.004 ? "-" : signed ? "+" : "";
        // Comma for the cents, and thousands grouped only from ten thousand, as the app writes them.
        double size = Math.abs(value);
        String number = size < 10000 ? String.format(PT, "%.2f", size) : String.format(PT, "%,.2f", size).replace('.', '\u00a0');
        return sign + currency + number;
    }

    private static String day(long utcMidnight) {
        SimpleDateFormat format = new SimpleDateFormat("d MMM", Locale.UK);
        format.setTimeZone(TimeZone.getTimeZone("UTC"));
        return format.format(new Date(utcMidnight));
    }

    private float measure(String value, float size, Typeface face) {
        paint.setTypeface(face);
        paint.setTextSize(size);
        paint.setLetterSpacing(0);
        return paint.measureText(value);
    }

    private float text(String value, float x, float y, float size, Typeface face, int color) {
        return text(value, x, y, size, face, color, 0);
    }

    /** Draws and returns where the text ends. */
    private float text(String value, float x, float y, float size, Typeface face, int color, float spacing) {
        paint.setShader(null);
        paint.setStyle(Paint.Style.FILL);
        paint.setTypeface(face);
        paint.setTextSize(size);
        paint.setColor(color);
        paint.setLetterSpacing(spacing);
        canvas.drawText(value, x, y, paint);
        return x + paint.measureText(value);
    }

    private void right(String value, float x, float y, float size, Typeface face, int color) {
        text(value, x - measure(value, size, face), y, size, face, color);
    }

    private void center(String value, float x, float y, float size, Typeface face, int color, float maxWidth) {
        float needed = measure(value, size, face);
        if (needed > maxWidth) {
            size *= maxWidth / needed;
            needed = maxWidth;
        }
        text(value, x - needed / 2, y, size, face, color);
    }

    /** Solid line for what happened, dashed for the forecast. */
    private void chart(JSONArray actual, JSONArray forecast, RectF area) throws JSONException {
        int future = forecast == null ? 0 : Math.max(0, forecast.length() - 1);
        int count = actual.length() + future;
        if (actual.length() == 0 || count < 2) return;

        double min = actual.getDouble(0), max = min;
        for (int i = 0; i < actual.length(); i++) {
            min = Math.min(min, actual.getDouble(i));
            max = Math.max(max, actual.getDouble(i));
        }
        for (int i = 0; i < future; i++) {
            min = Math.min(min, forecast.getDouble(i + 1));
            max = Math.max(max, forecast.getDouble(i + 1));
        }
        if (max - min < 1) {
            max += 1;
            min -= 1;
        }

        Path line = new Path();
        float x = area.left, y = 0;
        for (int i = 0; i < actual.length(); i++) {
            x = area.left + area.width() * i / (count - 1);
            y = (float) (area.bottom - (actual.getDouble(i) - min) / (max - min) * area.height());
            if (i == 0) line.moveTo(x, y);
            else line.lineTo(x, y);
        }

        Path fill = new Path(line);
        fill.lineTo(x, area.bottom);
        fill.lineTo(area.left, area.bottom);
        fill.close();
        paint.setStyle(Paint.Style.FILL);
        paint.setShader(new LinearGradient(0, area.top, 0, area.bottom, 0x24FFFFFF, 0x00FFFFFF, Shader.TileMode.CLAMP));
        canvas.drawPath(fill, paint);
        paint.setShader(null);

        paint.setStyle(Paint.Style.STROKE);
        paint.setStrokeJoin(Paint.Join.ROUND);
        paint.setStrokeCap(Paint.Cap.ROUND);
        paint.setStrokeWidth(2);
        paint.setColor(TEXT);
        canvas.drawPath(line, paint);

        if (future > 0) {
            Path dashed = new Path();
            dashed.moveTo(x, y);
            for (int i = 0; i < future; i++) {
                float nx = area.left + area.width() * (actual.length() + i) / (count - 1);
                float ny = (float) (area.bottom - (forecast.getDouble(i + 1) - min) / (max - min) * area.height());
                dashed.lineTo(nx, ny);
            }
            paint.setStrokeWidth(1.5f);
            paint.setColor(FAINT);
            paint.setPathEffect(new DashPathEffect(new float[] {4, 4}, 0));
            canvas.drawPath(dashed, paint);
            paint.setPathEffect(null);
        }

        paint.setStyle(Paint.Style.FILL);
        paint.setColor(TEXT);
        canvas.drawCircle(x, y, 3, paint);
    }
}
