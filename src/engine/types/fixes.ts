export interface FixChanges {
	functionsReordered: number;
	statementsMoved: number;
}

export interface FixResult {
	file: string;
	fixed: boolean;
	originalContent: string;
	fixedContent: string;
	changes: FixChanges;
	errors: string[];
}
