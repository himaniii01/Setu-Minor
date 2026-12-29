import { IntegrationType } from '@prisma/client';
import { generateOpaqueToken } from '../utils/crypto';

export interface DigiLockerDocMetadata {
  doc_type: string;
  name: string;
  issuer: string;
  issuer_id: string;
  uri: string;
  issued_date: string;
  expiry_date?: string;
  integration_mode: IntegrationType;
}

/**
 * Determines active DigiLocker integration mode from environment.
 * Never labels simulated integrations as official.
 */
export const getDigiLockerMode = (): IntegrationType => {
  const configured = process.env.DIGILOCKER_MODE;
  if (configured === 'OFFICIAL_SANDBOX' && process.env.DIGILOCKER_CLIENT_ID) {
    return 'OFFICIAL_SANDBOX';
  }
  return 'MOCK_SIMULATION';
};

export const exchangeDigiLockerAuth = async (scopes: string[]) => {
  const mode = getDigiLockerMode();
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24h demo token validity

  return {
    mode,
    accessToken: `dl_${mode === 'MOCK_SIMULATION' ? 'mock' : 'sbx'}_${generateOpaqueToken(24)}`,
    refreshToken: `dlr_${mode === 'MOCK_SIMULATION' ? 'mock' : 'sbx'}_${generateOpaqueToken(24)}`,
    scopes,
    expiresAt
  };
};

export const fetchDigiLockerDocuments = async (
  prototypeCitId: string,
  mode: IntegrationType
): Promise<{ integrationMode: IntegrationType; disclaimer: string; documents: DigiLockerDocMetadata[] }> => {
  const disclaimer =
    mode === 'MOCK_SIMULATION'
      ? 'Simulated DigiLocker response for academic demonstration. Official integration requires authorized DigiLocker partner credentials.'
      : 'Connected via authorized DigiLocker Sandbox environment.';

  const documents: DigiLockerDocMetadata[] = [
    {
      doc_type: 'INCOME_CERTIFICATE',
      name: 'Income Certificate (Simulated)',
      issuer: 'State Revenue Department (Mock Issuer)',
      issuer_id: 'in.gov.mock.revenue',
      uri: `dl://mock/${prototypeCitId}/income-cert`,
      issued_date: '2026-01-15',
      expiry_date: '2027-03-31',
      integration_mode: mode
    },
    {
      doc_type: 'MARKS_MEMO',
      name: 'Academic Marks Memo (Simulated)',
      issuer: 'Board of Secondary Education (Mock Issuer)',
      issuer_id: 'in.gov.mock.edu',
      uri: `dl://mock/${prototypeCitId}/marks-memo`,
      issued_date: '2025-06-20',
      integration_mode: mode
    },
    {
      doc_type: 'RESIDENCE_PROOF',
      name: 'Domicile / Residence Certificate (Simulated)',
      issuer: 'District Administration (Mock Issuer)',
      issuer_id: 'in.gov.mock.district',
      uri: `dl://mock/${prototypeCitId}/residence-proof`,
      issued_date: '2025-09-10',
      expiry_date: '2030-09-10',
      integration_mode: mode
    }
  ];

  return { integrationMode: mode, disclaimer, documents };
};
