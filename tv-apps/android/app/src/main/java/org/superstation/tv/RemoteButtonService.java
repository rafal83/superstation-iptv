package org.superstation.tv;

import android.accessibilityservice.AccessibilityService;
import android.content.Intent;
import android.view.KeyEvent;
import android.view.accessibility.AccessibilityEvent;

/**
 * Intercepts a chosen remote button (by default keyCode 4057, the TCL Media button) before the TV's own shortcut
 * handler sees it, and opens Superstation instead. Listens to no screen events, only hardware key presses.
 */
public class RemoteButtonService extends AccessibilityService {
    static final String PREFS = "app";
    static final String KEY_SHORTCUT = "shortcut_key";
    static final int DEFAULT_SHORTCUT_KEY = 4057; // TCL Google TV "Media" remote key

    interface KeyListener {
        void onKeyCaptured(int keyCode);
    }

    private static volatile KeyListener captureListener;

    static void setCaptureListener(KeyListener listener) {
        captureListener = listener;
    }

    static boolean isReservedKey(int keyCode) {
        switch (keyCode) {
            case KeyEvent.KEYCODE_DPAD_UP:
            case KeyEvent.KEYCODE_DPAD_DOWN:
            case KeyEvent.KEYCODE_DPAD_LEFT:
            case KeyEvent.KEYCODE_DPAD_RIGHT:
            case KeyEvent.KEYCODE_DPAD_CENTER:
            case KeyEvent.KEYCODE_ENTER:
            case KeyEvent.KEYCODE_NUMPAD_ENTER:
            case KeyEvent.KEYCODE_BACK:
            case KeyEvent.KEYCODE_HOME:
            case KeyEvent.KEYCODE_MENU:
            case KeyEvent.KEYCODE_POWER:
            case KeyEvent.KEYCODE_VOLUME_UP:
            case KeyEvent.KEYCODE_VOLUME_DOWN:
            case KeyEvent.KEYCODE_VOLUME_MUTE:
                return true;
            default:
                return false;
        }
    }

    @Override
    protected boolean onKeyEvent(KeyEvent event) {
        int keyCode = event.getKeyCode();
        KeyListener listener = captureListener;
        if (listener != null) {
            if (isReservedKey(keyCode)) return false;
            if (event.getAction() == KeyEvent.ACTION_DOWN && event.getRepeatCount() == 0) {
                captureListener = null;
                listener.onKeyCaptured(keyCode);
            }
            return true;
        }

        int targetKey = getSharedPreferences(PREFS, MODE_PRIVATE).getInt(KEY_SHORTCUT, DEFAULT_SHORTCUT_KEY);
        if (targetKey > 0 && keyCode == targetKey) {
            if (event.getAction() == KeyEvent.ACTION_DOWN && event.getRepeatCount() == 0) {
                Intent launch = new Intent(this, MainActivity.class);
                launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK
                        | Intent.FLAG_ACTIVITY_SINGLE_TOP
                        | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT);
                startActivity(launch);
            }
            return true;
        }
        return false;
    }

    @Override
    public void onAccessibilityEvent(AccessibilityEvent event) {
        // Unused: accessibilityEventTypes is empty so no UI events are dispatched here.
    }

    @Override
    public void onInterrupt() {
    }
}
