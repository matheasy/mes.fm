package fm.mes.gallery;

import android.content.Intent;
import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(MesMediaPlugin.class);
        super.onCreate(savedInstanceState);
        MesMediaPlugin.addFromIntent(this, getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        MesMediaPlugin.addFromIntent(this, intent);
    }
}
