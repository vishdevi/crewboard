"use client";
import { useCallback, useEffect, useRef, useState } from "react";

export function useDebounce(value, delay = 350) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return debounced;
}

/** Runs `fetcher` on mount and whenever `deps` change. Keeps the previous data while reloading. */
export function useFetch(fetcher, deps = []) {
  const [state, setState] = useState({ data: null, loading: true, error: null });
  const latest = useRef(fetcher);
  const requestId = useRef(0);
  latest.current = fetcher;

  const load = useCallback(async () => {
    const id = ++requestId.current;
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const data = await latest.current();
      if (id === requestId.current) setState({ data, loading: false, error: null });
    } catch (e) {
      if (id === requestId.current) setState({ data: null, loading: false, error: e.message });
    }
  }, []);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, deps);
  return { ...state, reload: load };
}
