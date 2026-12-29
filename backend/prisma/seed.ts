import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Seeding SETU PostgreSQL database (RBAC, Services, API Registry, Eligibility Rules)...');

  // 1. Seed Roles
  const roleDefs = [
    { name: 'CITIZEN' as const, description: 'Standard citizen account with access to personal records' },
    { name: 'ADMIN' as const, description: 'Platform administrator with full monitoring and management access' },
    {
      name: 'DEPARTMENT_OPERATOR' as const,
      description: 'Government department operator for application & document review'
    }
  ];

  const roles: Record<string, string> = {};
  for (const r of roleDefs) {
    const row = await prisma.role.upsert({
      where: { name: r.name },
      update: { description: r.description },
      create: r
    });
    roles[r.name] = row.role_id;
  }

  // 2. Seed Permissions
  const permDefs = [
    { code: 'applications:review', description: 'Review, approve, or reject citizen applications' },
    { code: 'documents:verify', description: 'Verify or reject uploaded citizen documents' },
    { code: 'services:manage', description: 'Create and update government services' },
    { code: 'rules:manage', description: 'Create and toggle versioned eligibility rules' },
    { code: 'users:manage', description: 'View citizens and manage account suspensions' },
    { code: 'audit:read', description: 'Read audit logs and API transaction logs' }
  ];

  for (const p of permDefs) {
    const perm = await prisma.permission.upsert({
      where: { code: p.code },
      update: { description: p.description },
      create: p
    });

    await prisma.rolePermission.upsert({
      where: { role_id_permission_id: { role_id: roles.ADMIN, permission_id: perm.permission_id } },
      update: {},
      create: { role_id: roles.ADMIN, permission_id: perm.permission_id }
    });

    if (p.code === 'applications:review' || p.code === 'documents:verify') {
      await prisma.rolePermission.upsert({
        where: {
          role_id_permission_id: { role_id: roles.DEPARTMENT_OPERATOR, permission_id: perm.permission_id }
        },
        update: {},
        create: { role_id: roles.DEPARTMENT_OPERATOR, permission_id: perm.permission_id }
      });
    }
  }

  // 3. Seed Admin Account ONLY if explicitly supplied via environment variables
  const adminEmail = process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase();
  const adminMobile = process.env.SEED_ADMIN_MOBILE?.trim();
  const adminPassword = process.env.SEED_ADMIN_PASSWORD;

  if (adminEmail && adminMobile && adminPassword && adminPassword.length >= 8) {
    const existingAdmin = await prisma.user.findUnique({ where: { email: adminEmail } });
    if (!existingAdmin) {
      const password_hash = await bcrypt.hash(adminPassword, 12);
      await prisma.user.create({
        data: {
          email: adminEmail,
          mobile_number: adminMobile,
          password_hash,
          role: 'ADMIN',
          role_id: roles.ADMIN,
          is_email_verified: true,
          is_mobile_verified: true,
          notification_preference: { create: {} }
        }
      });
      console.log(`✅ Created seed admin user: ${adminEmail}`);
    } else {
      console.log(`ℹ️ Seed admin user already exists: ${adminEmail}`);
    }
  } else {
    console.log('ℹ️ Skipping admin seed (set SEED_ADMIN_EMAIL, SEED_ADMIN_MOBILE, SEED_ADMIN_PASSWORD to create one).');
  }

  // 4. Seed API Registry Connectors (honestly labeled as MOCK)
  const existingEdistrict = await prisma.aPIRegistry.findFirst({
    where: { service_name: 'e-District Revenue Connector (Mock)' }
  });
  const edistrictApi =
    existingEdistrict ||
    (await prisma.aPIRegistry.create({
      data: {
        service_name: 'e-District Revenue Connector (Mock)',
        base_url: 'http://localhost:5000/mock/edistrict',
        docs_url: 'http://localhost:5000/api/docs',
        api_version: 'v1',
        protocol: 'REST',
        environment: 'MOCK',
        health: 'HEALTHY'
      }
    }));

  const existingSch = await prisma.aPIRegistry.findFirst({
    where: { service_name: 'Scholarship Portal Connector (Mock)' }
  });
  const schApi =
    existingSch ||
    (await prisma.aPIRegistry.create({
      data: {
        service_name: 'Scholarship Portal Connector (Mock)',
        base_url: 'http://localhost:5000/mock/scholarships',
        docs_url: 'http://localhost:5000/api/docs',
        api_version: 'v1',
        protocol: 'REST',
        environment: 'MOCK',
        health: 'HEALTHY'
      }
    }));

  // 5. Seed Core Government Services (honestly labeled as MOCK_SIMULATION / PUBLIC_OPEN_DATA)
  const services = [
    {
      code: 'INC-CERT-01',
      name: 'Income Certificate',
      provider: 'State Revenue Department (Simulated)',
      department: 'Revenue Department',
      category: 'Citizen Certificates',
      integration_type: 'MOCK_SIMULATION' as const,
      state: 'Central/State Neutral',
      required_documents: 'IDENTITY_PROOF, ADDRESS_PROOF, INCOME_DECLARATION',
      description: 'Official income certificate for scholarships, subsidies, and welfare schemes.',
      fee_info: 'Varies by state portal (mock: Rs. 0)',
      processing_time: '7-15 working days (indicative)',
      api_registry_id: edistrictApi.api_registry_id
    },
    {
      code: 'RES-CERT-02',
      name: 'Domicile & Residence Certificate',
      provider: 'State Revenue Department (Simulated)',
      department: 'Revenue Department',
      category: 'Citizen Certificates',
      integration_type: 'MOCK_SIMULATION' as const,
      state: 'Central/State Neutral',
      required_documents: 'IDENTITY_PROOF, RESIDENCE_PROOF',
      description: 'Proof of state residence required for local quotas, education, and public employment.',
      fee_info: 'Varies by state portal (mock: Rs. 0)',
      processing_time: '7-14 working days (indicative)',
      api_registry_id: edistrictApi.api_registry_id
    },
    {
      code: 'SCH-POST-01',
      name: 'Post-Matric Tuition Fee Reimbursement',
      provider: 'Department of Higher Education (Simulated)',
      department: 'Higher Education',
      category: 'Education & Scholarships',
      integration_type: 'MOCK_SIMULATION' as const,
      state: 'Central/State Neutral',
      required_documents: 'INCOME_CERTIFICATE, MARKS_MEMO, IDENTITY_PROOF',
      description: 'Tuition fee reimbursement and maintenance support for eligible students.',
      fee_info: 'No application fee',
      processing_time: '30-45 days (indicative)',
      api_registry_id: schApi.api_registry_id
    },
    {
      code: 'SCH-MERIT-02',
      name: 'National Merit Scholarship Scheme',
      provider: 'Ministry of Education (Simulated)',
      department: 'School & Higher Education',
      category: 'Education & Scholarships',
      integration_type: 'MOCK_SIMULATION' as const,
      state: 'Central Government',
      required_documents: 'INCOME_CERTIFICATE, MARKS_MEMO, BANK_PASSBOOK',
      description: 'Annual merit stipend for high-performing students from eligible low-income households.',
      fee_info: 'No application fee',
      processing_time: '30-60 days (indicative)',
      api_registry_id: schApi.api_registry_id
    },
    {
      code: 'HLT-CARD-01',
      name: 'Universal Health Insurance Card (PM-JAY Screening)',
      provider: 'National Health Authority (Simulated)',
      department: 'Health & Family Welfare',
      category: 'Health & Medical Welfare',
      integration_type: 'MOCK_SIMULATION' as const,
      state: 'Central Government',
      required_documents: 'IDENTITY_PROOF, RATION_CARD',
      description: 'Cashless secondary and tertiary hospital coverage screening for eligible households.',
      fee_info: 'No application fee',
      processing_time: '7-10 working days (indicative)',
      api_registry_id: edistrictApi.api_registry_id
    },
    {
      code: 'AGR-KSN-01',
      name: 'Farmer Income Support (PM-KISAN Screening)',
      provider: 'Ministry of Agriculture (Simulated)',
      department: 'Agriculture & Farmers Welfare',
      category: 'Agriculture & Farmers Welfare',
      integration_type: 'PUBLIC_OPEN_DATA' as const,
      state: 'Central Government',
      required_documents: 'IDENTITY_PROOF, LAND_TITLE, BANK_PASSBOOK',
      description: 'Direct income support screening for eligible landholding farming families.',
      fee_info: 'No application fee',
      processing_time: '15-30 days (indicative)',
      api_registry_id: edistrictApi.api_registry_id
    },
    {
      code: 'HSG-APPL-01',
      name: 'Affordable Urban Housing (PMAY Screening)',
      provider: 'Ministry of Housing & Urban Affairs (Simulated)',
      department: 'Housing & Urban Development',
      category: 'Housing & Site Allotment',
      integration_type: 'MOCK_SIMULATION' as const,
      state: 'Central Government',
      required_documents: 'INCOME_CERTIFICATE, IDENTITY_PROOF, RESIDENCE_PROOF',
      description: 'Housing assistance and interest subvention screening for EWS/LIG households.',
      fee_info: 'Varies by municipal body',
      processing_time: '30-60 days (indicative)',
      api_registry_id: edistrictApi.api_registry_id
    },
    {
      code: 'RTO-LIC-01',
      name: 'Learner Driving License (LLR)',
      provider: 'Transport Department (Simulated)',
      department: 'Transport & RTO',
      category: 'Transport & RTO Services',
      integration_type: 'MOCK_SIMULATION' as const,
      state: 'Central/State Neutral',
      required_documents: 'IDENTITY_PROOF, AGE_PROOF',
      description: 'Online preliminary application for a 6-month learner driving license permit.',
      fee_info: 'Varies by state RTO',
      processing_time: '1-7 working days (indicative)',
      api_registry_id: edistrictApi.api_registry_id
    }
  ];

  for (const s of services) {
    await prisma.governmentService.upsert({
      where: { code: s.code },
      update: {},
      create: s
    });
  }

  // 6. Seed Versioned Eligibility Rules
  const rules = [
    {
      scheme_code: 'SCH-POST-01',
      scheme_title: 'Post-Matric Tuition Fee Reimbursement',
      version: 1,
      is_active: true,
      benefit: 'Up to 100% tuition fee waiver (preliminary rule)',
      description: 'Configurable income and attendance criteria for post-matric students.',
      criteria: {
        max_income: 250000,
        min_attendance: 75,
        allowed_categories: ['SC', 'ST', 'BC', 'OBC', 'EWS']
      }
    },
    {
      scheme_code: 'SCH-MERIT-02',
      scheme_title: 'National Merit Scholarship Scheme',
      version: 1,
      is_active: true,
      benefit: 'Annual stipend of Rs. 12,000 (preliminary rule)',
      description: 'Academic merit score and family income threshold check.',
      criteria: {
        max_income: 180000,
        min_marks_percentage: 80
      }
    },
    {
      scheme_code: 'INC-CERT-01',
      scheme_title: 'Income Certificate Concession Screening',
      version: 1,
      is_active: true,
      benefit: 'Preliminary EWS/concession income threshold check',
      description: 'Checks whether declared income falls within standard concession ceilings.',
      criteria: {
        max_income: 800000
      }
    },
    {
      scheme_code: 'AGR-KSN-01',
      scheme_title: 'Farmer Income Support (PM-KISAN)',
      version: 1,
      is_active: true,
      benefit: 'Rs. 6,000/year DBT screening (preliminary rule)',
      description: 'Cultivable landholding and non-taxpayer screening.',
      criteria: {
        min_land_size: 0.1,
        disallowed_taxpayer: true
      }
    },
    {
      scheme_code: 'HSG-APPL-01',
      scheme_title: 'Affordable Urban Housing (PMAY)',
      version: 1,
      is_active: true,
      benefit: 'Interest subvention & housing assistance screening',
      description: 'Income ceiling and first-time home ownership check.',
      criteria: {
        max_income: 600000,
        disallowed_house_owner: true
      }
    },
    {
      scheme_code: 'RTO-LIC-01',
      scheme_title: 'Learner Driving License (LLR)',
      version: 1,
      is_active: true,
      benefit: '6-month learner driving permit screening',
      description: 'Minimum age and self-declared fitness requirement.',
      criteria: {
        min_age: 18,
        required_fitness: true
      }
    }
  ];

  for (const r of rules) {
    await prisma.eligibilityRule.upsert({
      where: { scheme_code_version: { scheme_code: r.scheme_code, version: r.version } },
      update: {},
      create: r
    });
  }

  console.log('✅ SETU PostgreSQL seeding complete.');
}

main()
  .catch((err) => {
    console.error('❌ Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
