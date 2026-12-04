import {
  DOCUMENT_TYPES,
  EntityDocuments,
  documentLabel,
  uploadEntityDocument,
  type PendingDocument,
} from '../documents/EntityDocuments.tsx';

/** Papers kept per truck (FMJ keeps "#02 - L891487 - IMMATRICULATION 2026.pdf", "… INSURANCE 2026.pdf"). */
export const TRUCK_DOCUMENT_TYPES = DOCUMENT_TYPES.truck;

export type PendingTruckDocument = PendingDocument;

export function truckDocumentLabel(type: string, isFr: boolean): string {
  return documentLabel('truck', type, isFr);
}

/** Upload one file and attach it to a truck (photos are shrunk first). */
export async function uploadTruckDocument(token: string, truckId: string, documentType: string, file: File, name?: string): Promise<void> {
  await uploadEntityDocument(token, 'truck', truckId, documentType, file, name);
}

/** Documents section of the truck form (see EntityDocuments). */
export function TruckDocuments(props: {
  token: string;
  truckId: string | null;
  isFr: boolean;
  pending: PendingTruckDocument[];
  onPendingChange: (next: PendingTruckDocument[]) => void;
  onUploaded?: () => void;
}) {
  const { truckId, ...rest } = props;
  return <EntityDocuments owner="truck" ownerId={truckId} className="sm:col-span-3 lg:col-span-6" {...rest} />;
}
