import { IExecuteFunctions } from 'n8n-workflow';
import { PDFDocument, PDFName } from 'pdf-lib';
import { PdfAccessibility } from '../nodes/PdfAccessibility/PdfAccessibility.node';
import { PdfUtils } from '../nodes/PdfAccessibility/utils/pdfUtils';

describe('PDF Accessibility Node', () => {
	it('remediates PDF metadata and returns the modified document', async () => {
		const input = await createPdf();
		const output = await PdfUtils.remediatePdf(input, { title: 'Accessible report', language: 'en' });
		const document = await PDFDocument.load(output);

		expect(output).not.toEqual(input);
		expect(document.getTitle()).toBe('Accessible report');
		expect(document.catalog.get(PDFName.of('Lang'))?.toString()).toBe('(en)');
		expect(document.getSubject()).toBe('Accessibility metadata updated');
	});

	it('returns a remediated PDF binary from Remediate mode', async () => {
		const input = await createPdf();
		const { output, preparedBinary } = await executeNode('remediate', input);
		const remediated = await PDFDocument.load(Buffer.from(preparedBinary.data, 'base64'));

		expect(output.json.mode).toBe('remediation_only');
		expect(output.json.remediatedFileName).toBe('report-remediated.pdf');
		expect(output.json.improvementsApplied).toContain('Document language set to "fr"');
		expect(remediated.getTitle()).toBe('report');
		expect(remediated.catalog.get(PDFName.of('Lang'))?.toString()).toBe('(fr)');
		expect(output.binary?.data).toEqual(preparedBinary);
	});

	it('applies selected Custom metadata and reports unsupported operations', async () => {
		const input = await createPdf();
		const { output } = await executeNode('custom', input, ['metadata', 'headings']);
		const remediated = await PDFDocument.load(Buffer.from(output.binary!.data.data, 'base64'));

		expect(output.json.operationsApplied).toEqual(['metadata']);
		expect(output.json.operationsNotRemediated).toEqual(['headings']);
		expect(remediated.getTitle()).toBe('report');
		expect(remediated.catalog.get(PDFName.of('Lang'))?.toString()).toBe('(fr)');
	});

	it('preserves the existing Analyze mode output', async () => {
		const input = await createPdf();
		const { output } = await executeNode('analyze', input);

		expect(output).toEqual({
			json: {
				mode: 'analysis_only',
				message: 'Analysis completed - Phase 4 implementation ready',
				version: '3.0.0',
			},
		});
	});
});

async function createPdf(): Promise<Buffer> {
	const document = await PDFDocument.create();
	document.addPage();
	return Buffer.from(await document.save());
}

async function executeNode(mode: string, input: Buffer, customOperations: string[] = []) {
	let preparedBinary: { data: string; fileName: string; mimeType: string; fileSize: number } | undefined;
	const context = {
		getInputData: () => [{ json: {} }],
		getNodeParameter: (name: string) => {
			const parameters: Record<string, unknown> = {
				mode,
				wcagLevel: 'AA',
				advancedSettings: { language: 'fr' },
				inputMethod: 'binary',
				binaryPropertyName: 'data',
				customOperations,
			};
			return parameters[name];
		},
		helpers: {
			assertBinaryData: () => ({ fileName: 'report.pdf' }),
			getBinaryDataBuffer: async () => input,
			prepareBinaryData: async (data: Buffer, fileName: string, mimeType: string) => {
				preparedBinary = { data: data.toString('base64'), fileName, mimeType, fileSize: data.length };
				return preparedBinary;
			},
		},
		continueOnFail: () => false,
	};
	const [results] = await new PdfAccessibility().execute.call(context as unknown as IExecuteFunctions);
	return { output: results[0], preparedBinary: preparedBinary! };
}
