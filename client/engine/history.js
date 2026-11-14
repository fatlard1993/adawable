const LIMIT = 100;

/** Undo and redo over whole snapshots: songs are small, and a snapshot can't drift from what it restores */
export default class History {
	undoStack = [];
	redoStack = [];

	record(snapshot) {
		this.undoStack.push(structuredClone(snapshot));
		if (this.undoStack.length > LIMIT) this.undoStack.shift();
		this.redoBefore = this.redoStack;
		this.redoStack = [];
	}

	/** Takes back the last record when the change it guarded came to nothing, redo history and all */
	withdraw() {
		this.undoStack.pop();
		this.redoStack = this.redoBefore || [];
	}

	undo(current) {
		if (!this.undoStack.length) return null;
		this.redoStack.push(structuredClone(current));
		return this.undoStack.pop();
	}

	redo(current) {
		if (!this.redoStack.length) return null;
		this.undoStack.push(structuredClone(current));
		return this.redoStack.pop();
	}

	get canUndo() {
		return this.undoStack.length > 0;
	}

	get canRedo() {
		return this.redoStack.length > 0;
	}
}
