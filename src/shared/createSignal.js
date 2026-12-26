export function createSignal() {
  const listeners = new Set();
  let current = null;

  return {
    emit(value) {
      current = value;
      listeners.forEach(listener => {
        try {
          listener(value);
        } catch (error) {
          console.error(error);
        }
      });
    },
    subscribe(listener) {
      listeners.add(listener);
      if (current) listener(current);
      return () => listeners.delete(listener);
    }
  };
}

export function countByGroup(items, groupOf) {
  const counts = {};

  items.forEach(item => {
    const group = groupOf(item);
    counts[group] = (counts[group] || 0) + 1;
  });

  return counts;
}
