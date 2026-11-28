"use client";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { usePlatform } from "./PlatformContext";
import { apiFetch } from "@/lib/client";
import { createResourceCatalog } from "@/lib/resource-catalog.mjs";
const Context = createContext(null);
export const useResourceCatalog = () => useContext(Context);
export default function ResourceCatalogProvider({ children }) {
  const { user } = usePlatform();
  const [revision, setRevision] = useState(0);
  const scope = JSON.stringify([
    user.id,
    user.sessionVersion,
    user.role,
    user.managedSubjectIds,
    user.staffPermissions,
  ]);
  const catalog = useMemo(
    () =>
      createResourceCatalog({
        fetchCatalog: () => apiFetch("/api/resources/catalog"),
      }),
    [scope],
  );
  const clear = useCallback(() => {
    catalog.clear();
    setRevision((value) => value + 1);
  }, [catalog]);
  useEffect(() => {
    window.addEventListener("openlearn:resource-catalog-changed", clear);
    window.addEventListener("openlearn:signed-out", clear);
    return () => {
      window.removeEventListener("openlearn:resource-catalog-changed", clear);
      window.removeEventListener("openlearn:signed-out", clear);
      catalog.clear();
    };
  }, [catalog, clear]);
  return (
    <Context.Provider value={{ load: catalog.load, revision }}>
      {children}
    </Context.Provider>
  );
}
