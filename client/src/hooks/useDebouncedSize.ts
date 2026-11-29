import {useEffect, useState} from 'react';

interface Size {
  width: number;
  height: number;
}

/**
 * Keeps the last window size until resizing pauses. Layered backgrounds use
 * this so they are not regenerated and their animations are not restarted on
 * every resize frame; only the final size is applied.
 */
export function useDebouncedSize(
  width: number,
  height: number,
  delayMs = 180,
): Size {
  const [size, setSize] = useState<Size>({width, height});

  useEffect(() => {
    const id = setTimeout(() => {
      setSize(current =>
        current.width === width && current.height === height
          ? current
          : {width, height},
      );
    }, delayMs);

    return () => clearTimeout(id);
  }, [width, height, delayMs]);

  return size;
}
