package ke.tayad.app;

import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Reopened from the recent apps list: don't repeat an old tap on the widget.
        Uri link = getIntent().getData();
        boolean again = savedInstanceState != null || (getIntent().getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0;
        if (again && link != null && "open".equals(link.getHost())) getIntent().setData(null);
        registerPlugin(TayadFilesPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        // Stream notes files straight to the viewer (much faster than passing them through the plugin).
        getBridge().setWebViewClient(new TayadWebViewClient(getBridge()));
    }
}
