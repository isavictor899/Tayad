package ke.tayad.app;

import android.appwidget.AppWidgetManager;
import android.content.Intent;
import android.os.Bundle;
import android.view.View;
import androidx.appcompat.app.AppCompatActivity;

/** Asks what a square widget should show: when it's placed, and again from the widget's own settings. */
public class SquareChoiceActivity extends AppCompatActivity {
    private int id;

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        id = getIntent().getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID);
        // Backing out while placing it means no widget.
        setResult(RESULT_CANCELED, result());
        if (id == AppWidgetManager.INVALID_APPWIDGET_ID) {
            finish();
            return;
        }
        setContentView(R.layout.square_choice);
        row(R.id.choice_class, R.id.choice_class_now, TayadSquare.CLASS);
        row(R.id.choice_reading, R.id.choice_reading_now, TayadSquare.READING);
        row(R.id.choice_balance, R.id.choice_balance_now, TayadSquare.BALANCE);
    }

    private void row(int view, int tick, String show) {
        boolean now = TayadSquare.chosen(this, id) && show.equals(TayadSquare.shows(this, id));
        findViewById(tick).setVisibility(now ? View.VISIBLE : View.GONE);
        findViewById(view).setOnClickListener(v -> {
            TayadSquare.choose(this, id, show);
            setResult(RESULT_OK, result());
            finish();
        });
    }

    private Intent result() {
        return new Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id);
    }
}
