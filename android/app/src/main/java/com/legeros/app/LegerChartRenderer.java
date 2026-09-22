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
        if (width <= 0) width = 300;
        if (height <= 0) height = 120;

        Bitmap bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(bitmap);

        List<Float> points = parsePoints(rawPointsJson);
        if (points.size() < 2) {
            // Default graceful placeholder curve
            points = new ArrayList<>();
            points.add(10f);
            points.add(14f);
            points.add(12f);
            points.add(18f);
            points.add(22f);
            points.add(20f);
            points.add(25f);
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

        float paddingX = 4f;
        float paddingTop = 8f;
        float paddingBottom = 6f;
        float drawWidth = width - (paddingX * 2);
        float drawHeight = height - paddingTop - paddingBottom;

        Path linePath = new Path();
        Path fillPath = new Path();

        int count = points.size();
        float stepX = drawWidth / (float) (count - 1);

        float firstX = paddingX;
        float firstY = paddingTop + (1f - ((points.get(0) - minVal) / (maxVal - minVal))) * drawHeight;

        linePath.moveTo(firstX, firstY);
        fillPath.moveTo(firstX, height);
        fillPath.lineTo(firstX, firstY);

        for (int i = 1; i < count; i++) {
            float x = paddingX + (i * stepX);
            float y = paddingTop + (1f - ((points.get(i) - minVal) / (maxVal - minVal))) * drawHeight;

            if (isStepMode) {
                float prevX = paddingX + ((i - 1) * stepX);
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
        fillPath.lineTo(lastX, height);
        fillPath.close();

        // 1. Draw Area Gradient Fill
        Paint fillPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        fillPaint.setStyle(Paint.Style.FILL);
        fillPaint.setShader(new LinearGradient(
            0, paddingTop,
            0, height,
            gradientTopColor,
            Color.TRANSPARENT,
            Shader.TileMode.CLAMP
        ));
        canvas.drawPath(fillPath, fillPaint);

        // 2. Draw Line Stroke
        Paint linePaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        linePaint.setColor(lineColor);
        linePaint.setStyle(Paint.Style.STROKE);
        linePaint.setStrokeWidth(2.5f);
        linePaint.setStrokeCap(Paint.Cap.ROUND);
        linePaint.setStrokeJoin(Paint.Join.ROUND);
        canvas.drawPath(linePath, linePaint);

        // 3. Draw End Tick Dot
        float lastVal = points.get(count - 1);
        float endY = paddingTop + (1f - ((lastVal - minVal) / (maxVal - minVal))) * drawHeight;

        Paint dotPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        dotPaint.setColor(lineColor);
        dotPaint.setStyle(Paint.Style.FILL);
        canvas.drawCircle(lastX, endY, 3.5f, dotPaint);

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
