package ke.tayad.app;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(TayadFilesPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        // Stream notes files straight to the viewer (much faster than passing them through the plugin).
        getBridge().setWebViewClient(new TayadWebViewClient(getBridge()));
    }
}
