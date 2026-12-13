package org.superstation.tv;

import android.app.job.JobParameters;
import android.app.job.JobService;

import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Every half hour (see WatchNext.schedule): the TV's "Continue watching" row follows what was watched elsewhere. */
public final class WatchNextJob extends JobService {
    private static final ExecutorService ONE = Executors.newSingleThreadExecutor();

    @Override
    public boolean onStartJob(final JobParameters params) {
        ONE.execute(() -> jobFinished(params, !WatchNext.run(getApplicationContext())));
        return true;
    }

    @Override
    public boolean onStopJob(JobParameters params) {
        return true; // (tried again later)
    }
}
