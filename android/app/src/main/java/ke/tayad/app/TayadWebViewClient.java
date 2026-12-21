package ke.tayad.app;

import android.net.Uri;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeWebViewClient;

/** Capacitor's web view client, plus the route that streams notes files to the viewer. */
public class TayadWebViewClient extends BridgeWebViewClient {
    private final Bridge bridge;

    public TayadWebViewClient(Bridge bridge) {
        super(bridge);
        this.bridge = bridge;
    }

    @Override
    public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
        Uri u = request.getUrl();
        if (FileRoute.PATH.equals(u.getPath()) && bridge.getHost().equals(u.getHost())) return FileRoute.serve(bridge.getContext(), request);
        return super.shouldInterceptRequest(view, request);
    }
}
