import { Dialog } from "@kobalte/core/dialog";
import type { JSX } from "solid-js";

import { Button } from "@/components/atoms/Button";
import { Kbd } from "@/components/atoms/Kbd";

interface Props {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  title: JSX.Element;
  crumb?: JSX.Element;
  primaryLabel?: string;
  primaryDisabled?: boolean;
  onPrimary?: () => void;
  footer?: JSX.Element;
  width?: number;
  children: JSX.Element;
}

export function Sheet(props: Props) {
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange} modal>
      <Dialog.Portal>
        <Dialog.Overlay class="sheet-overlay">
          <Dialog.Content
            class="sheet"
            style={{ width: `${props.width ?? 540}px` }}
          >
            <div class="sheet-header">
              <div class="sheet-title">
                <Button
                  variant="icon"
                  onClick={() => props.onOpenChange(false)}
                  ariaLabel="back"
                >
                  ←
                </Button>
                <span>{props.title}</span>
                {props.crumb && <span class="crumb mono">· {props.crumb}</span>}
              </div>
              {props.primaryLabel && (
                <Button
                  variant="primary"
                  disabled={props.primaryDisabled}
                  onClick={props.onPrimary}
                >
                  {props.primaryLabel}
                  <Kbd>⌘↵</Kbd>
                </Button>
              )}
            </div>
            <div class="sheet-body">{props.children}</div>
            {props.footer && <div class="sheet-footer">{props.footer}</div>}
          </Dialog.Content>
        </Dialog.Overlay>
      </Dialog.Portal>
    </Dialog>
  );
}
