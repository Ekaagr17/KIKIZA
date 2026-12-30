"use client";

import { useState } from "react";
import styles from "./ConceptVisualizers.module.css";

export interface InputDataPill {
  label: string;
  value: string;
}

export interface InputDataBarProps {
  items: readonly InputDataPill[];
  /** Optional inline editor rendered right below the bar when "Edit Data" is active. */
  editContent?: React.ReactNode;
  editLabel?: string;
  onReset?: () => void;
  /** Default text when inline edit button is clicked without custom editContent. */
  onEditClick?: () => void;
  isEditing?: boolean;
  dataTestId?: string;
}

export function InputDataBar({
  items,
  editContent,
  editLabel = "Edit Data",
  onReset,
  onEditClick,
  isEditing: controlledEditing,
  dataTestId = "input-data-bar",
}: InputDataBarProps) {
  const [internalEditing, setInternalEditing] = useState(false);
  const isEditing = controlledEditing ?? internalEditing;
  const canEdit = Boolean(editContent || onEditClick);

  function handleToggle() {
    if (onEditClick) {
      onEditClick();
      return;
    }
    setInternalEditing((prev) => !prev);
  }

  return (
    <div className={styles.inputBarWrap} data-testid={dataTestId}>
      <div className={styles.inputBar}>
        <div className={styles.inputBarItems} aria-label="Active input data">
          <span className={styles.inputBarPrefix}>Input</span>
          {items.map((item, idx) => (
            <span key={`${item.label}-${idx}`} className={styles.inputPill}>
              <span className={styles.inputPillLabel}>{item.label}:</span>{" "}
              <span className={styles.inputPillVal}>{item.value}</span>
            </span>
          ))}
        </div>

        <div className={styles.inputBarActions}>
          {onReset && isEditing && (
            <button
              type="button"
              className={styles.inputEditBtn}
              onClick={onReset}
            >
              Reset
            </button>
          )}
          {canEdit && (
            <button
              type="button"
              className={
                isEditing
                  ? `${styles.inputEditBtn} ${styles.inputEditBtnActive}`
                  : styles.inputEditBtn
              }
              aria-expanded={editContent ? isEditing : undefined}
              onClick={handleToggle}
            >
              {isEditing ? "Done" : editLabel}
            </button>
          )}
        </div>
      </div>

      {editContent && isEditing && (
        <div className={styles.inputBarDrawer}>{editContent}</div>
      )}
    </div>
  );
}
