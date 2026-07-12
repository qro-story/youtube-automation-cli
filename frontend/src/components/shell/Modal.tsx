import { Dialog } from "@kobalte/core/dialog";
import type { JSX } from "solid-js";

interface Props {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  children: JSX.Element;
  ariaLabel?: string;
  width?: number;
}

export function Modal(props: Props) {
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange} modal>
      <Dialog.Portal>
        <Dialog.Overlay class="modal-overlay">
          <Dialog.Content
            class="modal"
            style={{ "max-width": `${props.width ?? 600}px` }}
            aria-label={props.ariaLabel}
          >
            {props.children}
          </Dialog.Content>
        </Dialog.Overlay>
      </Dialog.Portal>
    </Dialog>
  );
}
