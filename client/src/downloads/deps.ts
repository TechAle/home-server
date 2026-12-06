import {refreshSkipTimes, skipDeps} from './skipTimes';
import type {DownloadJobDeps} from './jobs';
import {removeFile} from './paths';

/** Production wiring shared by the queue, episodes and the Android restore. */
export const jobDeps: DownloadJobDeps = {
  removeFile,
  refreshSkip: id => {
    void refreshSkipTimes(id, skipDeps);
  },
};
