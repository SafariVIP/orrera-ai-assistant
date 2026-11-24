"use client";

import { useId, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { toast } from "@/components/ui/toast";
import { chatStore } from "@/lib/chat/store";
import { PROJECT_COLORS, type Project, type ProjectColor } from "@/lib/chat/types";
import { cn } from "@/lib/utils";
import { PROJECT_COLOR_CLASS, PROJECT_COLOR_LABEL } from "./project-color";

export const PROJECT_INSTRUCTIONS_MAX = 3000;

function ProjectForm({ project, onSaved, onCancel }: { project?: Project; onSaved: (project: Project) => void; onCancel: () => void }) {
  const nameId = useId();
  const descriptionId = useId();
  const instructionsId = useId();
  const [name, setName] = useState(project?.name ?? "");
  const [description, setDescription] = useState(project?.description ?? "");
  const [color, setColor] = useState<ProjectColor>(project?.color ?? "jade");
  const [instructions, setInstructions] = useState(project?.instructions ?? "");

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) return;
    if (project) {
      chatStore.updateProject(project.id, { name, description, instructions, color });
      toast("Project updated", "success");
      onSaved({ ...project, name, description, instructions, color });
    } else {
      const created = chatStore.createProject({ name, description, instructions, color });
      toast("Project created", "success");
      onSaved(created);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="space-y-1.5">
        <label htmlFor={nameId} className="text-sm font-medium">
          Name
        </label>
        <Input id={nameId} autoFocus value={name} maxLength={80} placeholder="e.g. Product launch" onChange={(e) => setName(e.target.value)} />
      </div>
      <div className="space-y-1.5">
        <label htmlFor={descriptionId} className="text-sm font-medium">
          Description <span className="font-normal text-muted-foreground">(optional)</span>
        </label>
        <Input id={descriptionId} value={description} maxLength={280} placeholder="What is this project about?" onChange={(e) => setDescription(e.target.value)} />
      </div>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Colour</legend>
        <div role="radiogroup" aria-label="Project colour" className="flex flex-wrap gap-2.5">
          {PROJECT_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              role="radio"
              aria-checked={color === c}
              aria-label={PROJECT_COLOR_LABEL[c]}
              onClick={() => setColor(c)}
              className={cn(
                "size-9 rounded-full outline-none ring-offset-2 ring-offset-popover transition-shadow focus-visible:ring-2 focus-visible:ring-ring sm:size-8",
                PROJECT_COLOR_CLASS[c],
                color === c ? "ring-2 ring-foreground" : "hover:ring-2 hover:ring-border",
              )}
            />
          ))}
        </div>
      </fieldset>
      <div className="space-y-1.5">
        <label htmlFor={instructionsId} className="text-sm font-medium">
          Instructions <span className="font-normal text-muted-foreground">(optional)</span>
        </label>
        <Textarea
          id={instructionsId}
          rows={4}
          value={instructions}
          maxLength={PROJECT_INSTRUCTIONS_MAX}
          placeholder="How should the assistant behave in this project?"
          onChange={(e) => setInstructions(e.target.value)}
        />
        <p className="text-xs text-muted-foreground">Sent to the model with every chat started in this project.</p>
      </div>
      <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={!name.trim()}>
          {project ? "Save changes" : "Create project"}
        </Button>
      </div>
    </form>
  );
}

/** Create or edit a project. The form mounts fresh each time the dialog opens, so it needs no reset logic. */
export function ProjectDialog({
  open,
  project,
  onClose,
  onSaved,
}: {
  open: boolean;
  project?: Project;
  onClose: () => void;
  onSaved?: (project: Project) => void;
}) {
  return (
    <Modal
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title={project ? "Edit project" : "New project"}
      description="Projects group related chats and share instructions between them."
      size="lg"
    >
      <ProjectForm
        project={project}
        onCancel={onClose}
        onSaved={(saved) => {
          onClose();
          onSaved?.(saved);
        }}
      />
    </Modal>
  );
}
