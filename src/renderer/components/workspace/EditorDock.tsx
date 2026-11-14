import { lazy, Suspense, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { create } from "zustand";
import { Spinner } from "@/components/ui/primitives";

type Project = { id: string; name: string; localPath: string };
type Target = { element: HTMLDivElement; visible: boolean; project?: Project };
export interface EditorOpenRequest { sequence: number; path: string }
interface DockState {
  targets: Record<string, Target>;
  requests: Record<string, EditorOpenRequest>;
  register: (id: string, target: Target) => void;
  unregister: (id: string, element: HTMLDivElement) => void;
  openFile: (projectId: string, path: string) => void;
}
let sequence = 0;
export const useEditorDock = create<DockState>((set) => ({
  targets: {}, requests: {},
  register: (id, target) => set((state) => ({ targets: { ...state.targets, [id]: target } })),
  unregister: (id, element) => set((state) => {
    if (state.targets[id]?.element !== element) return state;
    const targets = { ...state.targets }; delete targets[id]; return { targets };
  }),
  openFile: (id, path) => set((state) => ({ requests: { ...state.requests, [id]: { sequence: ++sequence, path } } })),
}));

/** Destinos do mesmo editor: uma única instância mantém modelos, abas e textos pendentes. */
export function EditorSlot({ id, visible, project }: { id: string; visible: boolean; project?: Project }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    useEditorDock.getState().register(id, { element, visible, project });
    return () => useEditorDock.getState().unregister(id, element);
  }, [id, visible, project]);
  return <div ref={ref} className="h-full min-h-0 min-w-0" data-editor-slot={id} />;
}

const Editor = lazy(() => import("@/pages/EditorPage").then((module) => ({ default: module.EditorPage })));

/** O portal nunca troca de recipiente. Só seu hospedeiro DOM muda de lugar, sem remontar Monaco. */
export function SharedEditor() {
  const targets = useEditorDock((state) => state.targets);
  const requests = useEditorDock((state) => state.requests);
  const target = Object.values(targets).find((item) => item.visible);
  const [host] = useState(() => {
    const element = document.createElement("div");
    element.className = "h-full min-h-0 min-w-0";
    element.dataset.sharedEditor = "true";
    return element;
  });
  const parking = useRef<HTMLDivElement>(null);
  const [mounted, setMounted] = useState(false);
  useLayoutEffect(() => {
    const destination = target?.element ?? parking.current;
    if (destination && host.parentElement !== destination) destination.appendChild(host);
    if (target) setMounted(true);
  }, [host, target]);
  useLayoutEffect(() => () => host.remove(), [host]);
  return <div ref={parking} hidden aria-hidden="true">
    {mounted && createPortal(<Suspense fallback={<div className="flex h-full items-center justify-center"><Spinner /></div>}>
      <Editor visible={Boolean(target)} embedded={Boolean(target?.project)} projectRoot={target?.project?.localPath} openRequest={target?.project ? requests[target.project.id] : undefined} />
    </Suspense>, host)}
  </div>;
}
