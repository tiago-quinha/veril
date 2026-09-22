package com.legeros.app;

import android.content.Context;
import android.content.SharedPreferences;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "LegerWidget")
public class LegerWidgetPlugin extends Plugin {

    public static final String PREFS_NAME = "leger_widget_prefs";

    @PluginMethod
    public void updateWidgetData(PluginCall call) {
        try {
            Context context = getContext();
            SharedPreferences.Editor editor = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit();

            if (call.hasOption("currencySymbol")) {
                editor.putString("currency_symbol", call.getString("currencySymbol"));
            }
            if (call.hasOption("safeDailyBurn")) {
                editor.putString("safe_daily_burn", call.getString("safeDailyBurn"));
            }
            if (call.hasOption("velocity")) {
                editor.putString("velocity", call.getString("velocity"));
            }
            if (call.hasOption("cyclePace")) {
                editor.putString("cycle_pace", call.getString("cyclePace"));
            }
            if (call.hasOption("surplusText")) {
                editor.putString("surplus_text", call.getString("surplusText"));
            }
            if (call.hasOption("portfolioTotal")) {
                editor.putString("portfolio_total", call.getString("portfolioTotal"));
            }
            if (call.hasOption("portfolioReturn")) {
                editor.putString("portfolio_return", call.getString("portfolioReturn"));
            }
            if (call.hasOption("portfolioReturnPct")) {
                editor.putString("portfolio_return_pct", call.getString("portfolioReturnPct"));
            }
            if (call.hasOption("portfolioAssets")) {
                editor.putString("portfolio_assets", call.getString("portfolioAssets"));
            }
            if (call.hasOption("statusText")) {
                editor.putString("status_text", call.getString("statusText"));
            }
            if (call.hasOption("cycleBalance")) {
                editor.putString("cycle_balance", call.getString("cycleBalance"));
            }
            if (call.hasOption("cycleDaysInfo")) {
                editor.putString("cycle_days_info", call.getString("cycleDaysInfo"));
            }
            if (call.hasOption("mainGraphPoints")) {
                editor.putString("main_graph_points", call.getString("mainGraphPoints"));
            }
            if (call.hasOption("portfolioGraphPoints")) {
                editor.putString("portfolio_graph_points", call.getString("portfolioGraphPoints"));
            }

            editor.apply();

            // Refresh all 9 native home screen widget classes
            LegerBurnWidgetProvider.updateAllWidgets(context);
            LegerPortfolioWidgetProvider.updateAllWidgets(context);
            LegerCommandCenterWidgetProvider.updateAllWidgets(context);

            LegerMainGraphSmallWidget.updateAllWidgets(context);
            LegerMainGraphMediumWidget.updateAllWidgets(context);
            LegerMainGraphLargeWidget.updateAllWidgets(context);

            LegerPortfolioGraphSmallWidget.updateAllWidgets(context);
            LegerPortfolioGraphMediumWidget.updateAllWidgets(context);
            LegerPortfolioGraphLargeWidget.updateAllWidgets(context);

            call.resolve();
        } catch (Exception e) {
            call.reject("Failed to update widget data: " + e.getMessage());
        }
    }
}
