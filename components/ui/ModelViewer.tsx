"use client";

import { Bounds, Environment, Html, Lightformer, OrbitControls, useGLTF } from "@react-three/drei";
import { Canvas } from "@react-three/fiber";
import { Download, X } from "lucide-react";
import { Component, Suspense, useEffect, useRef, type ReactNode } from "react";

function Model({ url }: { url: string }) {
  // Bộ giải nén Draco nằm sẵn trong public/draco, không cần mạng.
  const { scene } = useGLTF(url, "/draco/");
  return <primitive object={scene} />;
}

class LoadGuard extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <Html center>
        <p className="w-56 text-center text-sm font-medium text-stone-700">Không mở được file .glb này.</p>
      </Html>
    );
  }
}

/** Khung xem file .glb vừa xuất. */
export default function ModelViewer({ name, title, onClose }: { name: string; title: string; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const url = `/renders/${name}.glb`;
  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-label="Xem mô hình 3D"
      onClose={onClose}
      className="m-auto h-[80dvh] w-[min(60rem,calc(100vw-1rem))] max-w-none overflow-hidden rounded-2xl bg-[#FFF3E4] p-0 backdrop:bg-stone-900/50"
    >
      <div className="flex h-full flex-col">
        <header className="flex items-center gap-2 border-b border-orange-900/10 bg-white/80 py-2 pl-4 pr-2">
          <h2 className="min-w-0 flex-1 truncate text-sm font-bold text-stone-900">{title}</h2>
          <a href={url} download className="btn-soft">
            <Download className="h-4 w-4" /> Tải .glb
          </a>
          <button type="button" className="icon-btn" aria-label="Đóng" onClick={() => dialog.current?.close()}>
            <X className="h-4 w-4" />
          </button>
        </header>
        <div className="min-h-0 flex-1">
          <Canvas camera={{ fov: 35, position: [3, 2, 5] }} dpr={[1, 2]}>
            <ambientLight intensity={0.4} />
            <directionalLight position={[-4, 6, 4]} intensity={1.6} color="#FFEBD6" />
            <LoadGuard>
              <Suspense
                fallback={
                  <Html center>
                    <p className="whitespace-nowrap text-sm font-medium text-stone-600">Đang mở mô hình…</p>
                  </Html>
                }
              >
                <Bounds fit clip observe margin={1.25}>
                  <Model url={url} />
                </Bounds>
                <Environment resolution={256}>
                  <color attach="background" args={["#CDBBA8"]} />
                  <Lightformer position={[-4, 4, 3]} scale={[5, 5, 1]} intensity={3} color="#FFEAD2" />
                  <Lightformer position={[5, 2, 2]} scale={[3, 6, 1]} intensity={1.2} />
                  <Lightformer position={[2, 4, -5]} scale={[6, 2, 1]} intensity={2.5} color="#FFB37A" />
                </Environment>
              </Suspense>
            </LoadGuard>
            <OrbitControls makeDefault enableDamping autoRotate autoRotateSpeed={0.8} />
          </Canvas>
        </div>
      </div>
    </dialog>
  );
}
