import {FileSystem} from 'react-native-file-access';
import type {TransferAdapter} from '../../types/downloads';

/** macOS uses a plain managed HTTP fetch and writes directly to the file. */
export const macosTransfer: TransferAdapter = {
  queuesNatively: false,

  start(job, media, events) {
    const managed = FileSystem.fetchManaged(
      media.url,
      {path: job.filePath, headers: media.headers},
      events.progress,
    );

    managed.result
      .then(async result => {
        if (!result.ok) {
          throw new Error(`Media server answered ${result.status}.`);
        }
        const info = await FileSystem.stat(job.filePath);
        events.done({bytes: info.size, total: info.size});
      })
      .catch(events.error);

    return managed.cancel;
  },
};
