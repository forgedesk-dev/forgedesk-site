'use strict';

const vscode = require('vscode');
const {
  validateEnvText,
  checkJsonText,
  csvSelectionToMarkdown
} = require('./lib/validators');

const COLLECTION_NAME = 'forgedesk-env-json-guard';

/**
 * Convert validator issues into VS Code diagnostics anchored cleanly to line ranges.
 * @param {vscode.TextDocument} document
 * @param {Array<{ severity: 'error' | 'warning', code: string, line: number, column: number, message: string }>} issues
 * @returns {vscode.Diagnostic[]}
 */
function issuesToDiagnostics(document, issues) {
  return issues.map((issue) => {
    const lineIndex = Math.max(0, Math.min(issue.line - 1, Math.max(0, document.lineCount - 1)));
    const lineText = document.lineAt(lineIndex).text;
    const startChar = Math.max(0, Math.min(issue.column - 1, lineText.length));
    const endChar = Math.max(startChar, lineText.length);
    const range = new vscode.Range(lineIndex, startChar, lineIndex, endChar);
    const severity = issue.severity === 'error'
      ? vscode.DiagnosticSeverity.Error
      : vscode.DiagnosticSeverity.Warning;
    const diag = new vscode.Diagnostic(range, issue.message, severity);
    diag.source = 'ForgeDesk';
    diag.code = issue.code;
    return diag;
  });
}

/**
 * @param {vscode.ExtensionContext} context
 */
function activate(context) {
  const diagnostics = vscode.languages.createDiagnosticCollection(COLLECTION_NAME);
  const output = vscode.window.createOutputChannel('ForgeDesk Env & JSON Guard');

  const clearOnClose = vscode.workspace.onDidCloseTextDocument((doc) => {
    diagnostics.delete(doc.uri);
  });

  const validateEnvCmd = vscode.commands.registerCommand(
    'forgedeskEnvJsonGuard.validateEnv',
    () => {
      const editor = vscode.window.activeTextEditor;
      if (!editor) {
        vscode.window.showWarningMessage('ForgeDesk: Open a .env file to validate.');
        return;
      }

      const { document } = editor;
      const result = validateEnvText(document.getText());
      diagnostics.set(document.uri, issuesToDiagnostics(document, result.issues));

      output.clear();
      output.appendLine(`[ForgeDesk] .env check: ${document.fileName}`);
      output.appendLine(`Keys parsed: ${result.keys.length} | Errors: ${result.errorCount} | Warnings: ${result.warningCount}`);

      if (result.issues.length === 0) {
        output.appendLine('All checks passed.');
        vscode.window.showInformationMessage(
          `ForgeDesk: .env valid (${result.keys.length} keys, 0 issues).`
        );
        return;
      }

      output.appendLine('');
      for (const issue of result.issues) {
        output.appendLine(`  [${issue.severity.toUpperCase()}] line ${issue.line}:${issue.column} (${issue.code}) ${issue.message}`);
      }
      output.show(true);

      const summary = `ForgeDesk: .env check found ${result.errorCount} error(s) and ${result.warningCount} warning(s).`;
      if (result.errorCount > 0) {
        vscode.window.showErrorMessage(summary);
      } else {
        vscode.window.showWarningMessage(summary);
      }
    }
  );

  const formatJsonCmd = vscode.commands.registerCommand(
    'forgedeskEnvJsonGuard.formatAndCheckJson',
    async () => {
      const editor = vscode.window.activeTextEditor;
      if (!editor) {
        vscode.window.showWarningMessage('ForgeDesk: Open a JSON file to check and format.');
        return;
      }

      const { document } = editor;
      const rawText = document.getText();
      const result = checkJsonText(rawText, { indent: 2 });
      diagnostics.set(document.uri, issuesToDiagnostics(document, result.issues));

      output.clear();
      output.appendLine(`[ForgeDesk] JSON check: ${document.fileName}`);

      if (!result.valid) {
        output.appendLine(`  [ERROR] line ${result.error.line}:${result.error.column} ${result.error.message}`);
        output.show(true);
        vscode.window.showErrorMessage(
          `ForgeDesk: Invalid JSON at line ${result.error.line}, column ${result.error.column}.`
        );
        return;
      }

      if (result.duplicateKeys.length > 0) {
        for (const dup of result.duplicateKeys) {
          output.appendLine(`  [WARNING] line ${dup.line}:${dup.column} (duplicate_key) ${dup.message}`);
        }
        output.show(true);
        const choice = await vscode.window.showWarningMessage(
          `ForgeDesk: JSON is valid but has ${result.duplicateKeys.length} duplicate key(s). Formatting would drop duplicates.`,
          'Format Anyway',
          'Keep As Is'
        );
        if (choice !== 'Format Anyway') {
          return;
        }
      } else {
        output.appendLine('Valid JSON, no duplicate keys detected.');
      }

      const fullRange = new vscode.Range(
        document.positionAt(0),
        document.positionAt(rawText.length)
      );
      await editor.edit((editBuilder) => {
        editBuilder.replace(fullRange, result.formatted);
      });

      vscode.window.showInformationMessage(
        result.duplicateKeys.length > 0
          ? `ForgeDesk: JSON formatted (${result.duplicateKeys.length} duplicate key warning(s) flagged).`
          : 'ForgeDesk: JSON is valid and formatted.'
      );
    }
  );

  const csvToMarkdownCmd = vscode.commands.registerCommand(
    'forgedeskEnvJsonGuard.csvToMarkdown',
    async () => {
      const editor = vscode.window.activeTextEditor;
      if (!editor) {
        vscode.window.showWarningMessage('ForgeDesk: Open a file and select CSV text first.');
        return;
      }

      const { selection, document } = editor;
      if (selection.isEmpty) {
        vscode.window.showWarningMessage('ForgeDesk: Select the CSV lines you want to convert.');
        return;
      }

      const selectedText = document.getText(selection);
      const markdown = csvSelectionToMarkdown(selectedText);
      if (!markdown) {
        vscode.window.showWarningMessage('ForgeDesk: Selection contained no CSV rows.');
        return;
      }

      await editor.edit((editBuilder) => {
        editBuilder.replace(selection, markdown);
      });
      vscode.window.showInformationMessage('ForgeDesk: Converted CSV selection to Markdown table.');
    }
  );

  context.subscriptions.push(
    diagnostics,
    output,
    clearOnClose,
    validateEnvCmd,
    formatJsonCmd,
    csvToMarkdownCmd
  );
}

function deactivate() {
  // Disposables are cleaned up via context.subscriptions.
}

module.exports = {
  activate,
  deactivate
};
