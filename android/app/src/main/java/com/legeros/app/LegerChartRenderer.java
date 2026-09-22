package com.legeros.app;

import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.LinearGradient;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.Shader;
import org.json.JSONArray;
import java.util.ArrayList;
import java.util.List;

public class LegerChartRenderer {

    /**
     * Renders a sleek, dark-themed line/sparkline chart with gradient area fill into an Android Bitmap
     */
    public static Bitmap renderChartBitmap(
        String rawPointsJson,
        int width,
        int height,
        int lineColor,
        int gradientTopColor,
        boolean isStepMode
    ) {
        if (width <= 0) width = 320;
        if (height <= 0) height = 140;

        // Supersample at 2x for retina-crisp rendering on OLED / high-DPI screens
        int scale = 2;
        int scaledWidth = width * scale;
        int scaledHeight = height * scale;

        Bitmap bitmap = Bitmap.createBitmap(scaledWidth, scaledHeight, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(bitmap);

        List<Float> points = parsePoints(rawPointsJson);
        if (points.size() < 2) {
            points = new ArrayList<>();
            points.add(10f);
            points.add(14f);
            points.add(12f);
            points.add(19f);
            points.add(24f);
            points.add(21f);
            points.add(28f);
        }

        float minVal = Float.MAX_VALUE;
        float maxVal = -Float.MAX_VALUE;
        for (float p : points) {
            if (p < minVal) minVal = p;
            if (p > maxVal) maxVal = p;
        }

        if (maxVal - minVal < 0.001f) {
            maxVal += 1f;
            minVal -= 1f;
        }

        float paddingX = 8f * scale;
        float paddingTop = 12f * scale;
        float paddingBottom = 10f * scale;
        float drawWidth = scaledWidth - (paddingX * 2);
        float drawHeight = scaledHeight - paddingTop - paddingBottom;

        // Draw subtle dashed/dotted horizontal gridlines
        Paint gridPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        gridPaint.setColor(Color.parseColor("#1f1f23"));
        gridPaint.setStyle(Paint.Style.STROKE);
        gridPaint.setStrokeWidth(1.5f * scale);
        
        float midGridY = paddingTop + (drawHeight * 0.5f);
        canvas.drawLine(paddingX, midGridY, scaledWidth - paddingX, midGridY, gridPaint);

        Path linePath = new Path();
        Path fillPath = new Path();

        int count = points.size();
        float stepX = drawWidth / (float) (count - 1);

        float firstX = paddingX;
        float firstY = paddingTop + (1f - ((points.get(0) - minVal) / (maxVal - minVal))) * drawHeight;

        linePath.moveTo(firstX, firstY);
        fillPath.moveTo(firstX, scaledHeight);
        fillPath.lineTo(firstX, firstY);

        for (int i = 1; i < count; i++) {
            float x = paddingX + (i * stepX);
            float y = paddingTop + (1f - ((points.get(i) - minVal) / (maxVal - minVal))) * drawHeight;

            if (isStepMode) {
                linePath.lineTo(x, paddingTop + (1f - ((points.get(i - 1) - minVal) / (maxVal - minVal))) * drawHeight);
                linePath.lineTo(x, y);

                fillPath.lineTo(x, paddingTop + (1f - ((points.get(i - 1) - minVal) / (maxVal - minVal))) * drawHeight);
                fillPath.lineTo(x, y);
            } else {
                float prevX = paddingX + ((i - 1) * stepX);
                float prevY = paddingTop + (1f - ((points.get(i - 1) - minVal) / (maxVal - minVal))) * drawHeight;
                float midX = (prevX + x) / 2f;
                linePath.cubicTo(midX, prevY, midX, y, x, y);
                fillPath.cubicTo(midX, prevY, midX, y, x, y);
            }
        }

        float lastX = paddingX + ((count - 1) * stepX);
        fillPath.lineTo(lastX, scaledHeight);
        fillPath.close();

        // 1. Draw Area Gradient Fill
        Paint fillPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        fillPaint.setStyle(Paint.Style.FILL);
        fillPaint.setShader(new LinearGradient(
            0, paddingTop,
            0, scaledHeight,
            gradientTopColor,
            Color.TRANSPARENT,
            Shader.TileMode.CLAMP
        ));
        canvas.drawPath(fillPath, fillPaint);

        // 2. Draw Glow/Underlay Stroke
        Paint glowPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        glowPaint.setColor(lineColor);
        glowPaint.setStyle(Paint.Style.STROKE);
        glowPaint.setStrokeWidth(4.5f * scale);
        glowPaint.setAlpha(40);
        canvas.drawPath(linePath, glowPaint);

        // 3. Draw Sharp Main Line Stroke
        Paint linePaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        linePaint.setColor(lineColor);
        linePaint.setStyle(Paint.Style.STROKE);
        linePaint.setStrokeWidth(2f * scale);
        linePaint.setStrokeCap(Paint.Cap.ROUND);
        linePaint.setStrokeJoin(Paint.Join.ROUND);
        canvas.drawPath(linePath, linePaint);

        // 4. Draw Precision End Tick Indicator Dot (Matching App CSS)
        float lastVal = points.get(count - 1);
        float endY = paddingTop + (1f - ((lastVal - minVal) / (maxVal - minVal))) * drawHeight;

        Paint dotGlow = new Paint(Paint.ANTI_ALIAS_FLAG);
        dotGlow.setColor(lineColor);
        dotGlow.setStyle(Paint.Style.FILL);
        dotGlow.setAlpha(40);
        canvas.drawCircle(lastX, endY, 6f * scale, dotGlow);

        Paint dotPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        dotPaint.setColor(Color.WHITE);
        dotPaint.setStyle(Paint.Style.FILL);
        canvas.drawCircle(lastX, endY, 3.5f * scale, dotPaint);

        Paint dotRing = new Paint(Paint.ANTI_ALIAS_FLAG);
        dotRing.setColor(Color.parseColor("#09090b"));
        dotRing.setStyle(Paint.Style.STROKE);
        dotRing.setStrokeWidth(1.5f * scale);
        canvas.drawCircle(lastX, endY, 3.5f * scale, dotRing);

        return bitmap;
    }

    private static List<Float> parsePoints(String json) {
        List<Float> list = new ArrayList<>();
        if (json == null || json.isEmpty()) return list;
        try {
            JSONArray arr = new JSONArray(json);
            for (int i = 0; i < arr.length(); i++) {
                list.add((float) arr.getDouble(i));
            }
        } catch (Exception ignored) {}
        return list;
    }
}
