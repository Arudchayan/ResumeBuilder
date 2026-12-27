import { Button, Dialog } from "@resume/ui";
import { useAppStore } from "../lib/store";

export function ProductModals() {
  const sessionOnly = useAppStore((s) => s.sessionOnly);
  const modal = useAppStore((s) => s.modal);
  const setModal = useAppStore((s) => s.setModal);
  const close = () => setModal(null);

  return (
    <>
      <Dialog open={modal === "about"} title="About Resume Forge" onClose={close}>
        <p>
          Resume Forge lets you edit and preview resumes without an account. Save a PDF through the print dialog or download a Word document.
          Your files stay in this browser unless you export them.
        </p>
        <p className="mt-3">To continue on another device, export a JSON backup and choose Import JSON in the library. Earlier Resume Builder backups work too.</p>
        <div className="mt-4">
          <Button onClick={close}>Close</Button>
        </div>
      </Dialog>
      <Dialog open={modal === "privacy"} title="Privacy" onClose={close}>
        <p>
          {sessionOnly ? "Drafts will disappear when this tab closes." : "Drafts are saved in this browser using IndexedDB."} Export files are created on your device. Loading an external photo sends a request to its host after you approve it.
        </p>
        <p className="mt-3">Clearing site data or leaving a private browsing session can erase drafts. Save a JSON backup first.</p>
        <div className="mt-4">
          <Button onClick={close}>Close</Button>
        </div>
      </Dialog>
      <Dialog open={modal === "shortcuts"} title="Keyboard shortcuts" onClose={close}>
        <ul className="list-disc space-y-1 pl-5">
          <li>
            <kbd>Ctrl/Cmd</kbd> + <kbd>Z</kbd> — Undo (outside text fields)
          </li>
          <li>
            <kbd>Ctrl/Cmd</kbd> + <kbd>Shift</kbd> + <kbd>Z</kbd> — Redo
          </li>
          <li>
            <kbd>Ctrl/Cmd</kbd> + <kbd>S</kbd> — Save now
          </li>
          <li>Native undo still works inside inputs and textareas</li>
        </ul>
        <div className="mt-4">
          <Button onClick={close}>Close</Button>
        </div>
      </Dialog>
    </>
  );
}
