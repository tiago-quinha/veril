package com.legeros.app;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "LegerWidget")
public class LegerWidgetPlugin extends Plugin {

    /** The page calls this when figures change. The widgets fetch them from the server themselves. */
    @PluginMethod
    public void updateWidgetData(PluginCall call) {
        VerilWidgets.refresh(getContext(), 5000, null);
        call.resolve();
    }

    @PluginMethod
    public void clear(PluginCall call) {
        VerilWidgets.clear(getContext());
        call.resolve();
    }
}
