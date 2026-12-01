package lan.homestream.share;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.widget.Toast;

public final class ShareActivity extends Activity {
    @Override
    protected void onCreate(Bundle previous) {
        super.onCreate(previous);
        Intent shared = getIntent();
        String destination = Intent.ACTION_SEND.equals(shared.getAction())
                ? ShareLink.destination(shared.getCharSequenceExtra(Intent.EXTRA_TEXT)) : null;
        if (destination == null) {
            Toast.makeText(this, "Partage un lien YouTube vers le salon.", Toast.LENGTH_LONG).show();
        } else {
            try {
                Intent browser = new Intent(Intent.ACTION_VIEW, Uri.parse(destination));
                browser.addCategory(Intent.CATEGORY_BROWSABLE);
                startActivity(browser);
            } catch (ActivityNotFoundException unavailable) {
                Toast.makeText(this, "Aucun navigateur disponible.", Toast.LENGTH_LONG).show();
            }
        }
        finish();
    }
}
