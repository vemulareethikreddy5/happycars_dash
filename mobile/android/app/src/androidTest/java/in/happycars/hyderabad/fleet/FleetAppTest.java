package in.happycars.hyderabad.fleet;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotNull;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import java.io.InputStream;
import org.junit.Test;
import org.junit.runner.RunWith;

@RunWith(AndroidJUnit4.class)
public class FleetAppTest {
    @Test
    public void bundledClientAndCallbackBelongToHappyCars() throws Exception {
        Context context = InstrumentationRegistry.getInstrumentation().getTargetContext();
        assertEquals("in.happycars.hyderabad.fleet", context.getPackageName());
        try (InputStream index = context.getAssets().open("public/index.html")) {
            assertNotNull(index);
        }
        Uri callback = Uri.parse("in.happycars.hyderabad.fleet://session/return");
        Intent intent = new Intent(Intent.ACTION_VIEW, callback).setPackage(context.getPackageName());
        assertNotNull(intent.resolveActivity(context.getPackageManager()));
    }
}
