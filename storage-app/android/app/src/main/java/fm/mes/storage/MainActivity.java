package fm.mes.storage;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(AppSavePlugin.class);
        registerPlugin(DiskScanPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
