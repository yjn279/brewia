/** 知らせを受け取る側を集めておき、notify でまとめて知らせる。subscribe が返す関数で、受け取るのをやめる。 */
export function createSignal() {
  const listeners = new Set<() => void>();
  return {
    notify: () => { for (const listener of listeners) listener(); },
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
}
