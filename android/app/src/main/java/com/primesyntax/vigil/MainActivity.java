package com.primesyntax.vigil;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(VigilNativePlugin.class);
        super.onCreate(savedInstanceState);
    }
}
