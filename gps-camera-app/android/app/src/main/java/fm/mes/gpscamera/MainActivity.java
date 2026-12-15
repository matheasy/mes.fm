package fm.mes.gpscamera;

import android.content.Intent;
import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(AppSavePlugin.class);
        super.onCreate(savedInstanceState);
        AppSavePlugin.addFromIntent(this, getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        AppSavePlugin.addFromIntent(this, intent);
    }
}
