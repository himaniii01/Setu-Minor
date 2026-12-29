export interface EligibilityCriteria {
  min_age?: number;
  max_age?: number;
  min_income?: number;
  max_income?: number;
  allowed_genders?: string[];
  allowed_states?: string[];
  allowed_categories?: string[];
  allowed_employment_statuses?: string[];
  allowed_education_levels?: string[];
  min_attendance?: number;
  min_marks_percentage?: number;
  min_land_size?: number;
  disallowed_taxpayer?: boolean;
  disallowed_house_owner?: boolean;
  required_ration_types?: string[];
  required_fitness?: boolean;
}

export interface EligibilityEvaluationResult {
  isEligible: boolean;
  reasons: string[];
  missingFields: string[];
  matchedCriteria: string[];
  disclaimer: string;
}

export const PRELIMINARY_DISCLAIMER =
  'This result is a preliminary eligibility assessment based on configured rules, not an official government determination.';

const normalize = (v: any) => String(v ?? '').trim().toLowerCase();

const isProvided = (v: any) => v !== undefined && v !== null && String(v).trim() !== '';

export const evaluateEligibilityCriteria = (
  criteria: EligibilityCriteria,
  fields: Record<string, any> = {}
): EligibilityEvaluationResult => {
  const reasons: string[] = [];
  const missingFields: string[] = [];
  const matchedCriteria: string[] = [];

  if (criteria.min_age !== undefined) {
    if (!isProvided(fields.age)) {
      missingFields.push('age');
    } else {
      const age = Number(fields.age);
      if (age < criteria.min_age) {
        reasons.push(`Applicant age (${age}) is below the minimum requirement of ${criteria.min_age} years.`);
      } else {
        matchedCriteria.push(`Age meets minimum (${criteria.min_age}+ years).`);
      }
    }
  }

  if (criteria.max_age !== undefined) {
    if (!isProvided(fields.age)) {
      if (!missingFields.includes('age')) missingFields.push('age');
    } else {
      const age = Number(fields.age);
      if (age > criteria.max_age) {
        reasons.push(`Applicant age (${age}) exceeds the maximum limit of ${criteria.max_age} years.`);
      } else {
        matchedCriteria.push(`Age within maximum (${criteria.max_age} years).`);
      }
    }
  }

  if (criteria.max_income !== undefined) {
    if (!isProvided(fields.annual_income)) {
      missingFields.push('annual_income');
    } else {
      const income = Number(fields.annual_income);
      if (income > criteria.max_income) {
        reasons.push(
          `Annual family income (Rs. ${income.toLocaleString('en-IN')}) exceeds the limit of Rs. ${criteria.max_income.toLocaleString('en-IN')}.`
        );
      } else {
        matchedCriteria.push(
          `Annual income is within limit (<= Rs. ${criteria.max_income.toLocaleString('en-IN')}).`
        );
      }
    }
  }

  if (criteria.min_income !== undefined) {
    if (!isProvided(fields.annual_income)) {
      if (!missingFields.includes('annual_income')) missingFields.push('annual_income');
    } else {
      const income = Number(fields.annual_income);
      if (income < criteria.min_income) {
        reasons.push(
          `Annual family income (Rs. ${income.toLocaleString('en-IN')}) is below minimum Rs. ${criteria.min_income.toLocaleString('en-IN')}.`
        );
      } else {
        matchedCriteria.push(
          `Annual income meets minimum (>= Rs. ${criteria.min_income.toLocaleString('en-IN')}).`
        );
      }
    }
  }

  if (criteria.allowed_categories?.length) {
    if (!isProvided(fields.category)) {
      missingFields.push('category');
    } else {
      const allowed = criteria.allowed_categories.map(normalize);
      if (!allowed.includes(normalize(fields.category))) {
        reasons.push(
          `Category "${fields.category}" is not covered (eligible: ${criteria.allowed_categories.join(', ')}).`
        );
      } else {
        matchedCriteria.push(`Category "${fields.category}" is eligible.`);
      }
    }
  }

  if (criteria.allowed_genders?.length) {
    if (!isProvided(fields.gender)) {
      missingFields.push('gender');
    } else {
      const allowed = criteria.allowed_genders.map(normalize);
      if (!allowed.includes(normalize(fields.gender))) {
        reasons.push(`This scheme applies to: ${criteria.allowed_genders.join(', ')}.`);
      } else {
        matchedCriteria.push(`Gender criterion satisfied.`);
      }
    }
  }

  if (criteria.allowed_states?.length) {
    if (!isProvided(fields.state)) {
      missingFields.push('state');
    } else {
      const allowed = criteria.allowed_states.map(normalize);
      if (!allowed.includes(normalize(fields.state))) {
        reasons.push(
          `State "${fields.state}" is not eligible (eligible states: ${criteria.allowed_states.join(', ')}).`
        );
      } else {
        matchedCriteria.push(`State residency criterion satisfied.`);
      }
    }
  }

  if (criteria.allowed_employment_statuses?.length) {
    if (!isProvided(fields.employment_status)) {
      missingFields.push('employment_status');
    } else {
      const allowed = criteria.allowed_employment_statuses.map(normalize);
      if (!allowed.includes(normalize(fields.employment_status))) {
        reasons.push(
          `Employment status "${fields.employment_status}" is not eligible (eligible: ${criteria.allowed_employment_statuses.join(', ')}).`
        );
      } else {
        matchedCriteria.push(`Employment status criterion satisfied.`);
      }
    }
  }

  if (criteria.allowed_education_levels?.length) {
    if (!isProvided(fields.education_level)) {
      missingFields.push('education_level');
    } else {
      const allowed = criteria.allowed_education_levels.map(normalize);
      if (!allowed.includes(normalize(fields.education_level))) {
        reasons.push(
          `Education level "${fields.education_level}" does not match requirement (${criteria.allowed_education_levels.join(', ')}).`
        );
      } else {
        matchedCriteria.push(`Education level criterion satisfied.`);
      }
    }
  }

  if (criteria.min_attendance !== undefined) {
    if (!isProvided(fields.college_attendance)) {
      missingFields.push('college_attendance');
    } else {
      const att = Number(fields.college_attendance);
      if (att < criteria.min_attendance) {
        reasons.push(`Attendance (${att}%) is below the required ${criteria.min_attendance}% threshold.`);
      } else {
        matchedCriteria.push(`Attendance meets threshold (${criteria.min_attendance}%).`);
      }
    }
  }

  if (criteria.min_marks_percentage !== undefined) {
    if (!isProvided(fields.marks_percentage)) {
      missingFields.push('marks_percentage');
    } else {
      const marks = Number(fields.marks_percentage);
      if (marks < criteria.min_marks_percentage) {
        reasons.push(`Academic score (${marks}%) is below the required ${criteria.min_marks_percentage}% threshold.`);
      } else {
        matchedCriteria.push(`Academic score meets threshold (${criteria.min_marks_percentage}%).`);
      }
    }
  }

  if (criteria.min_land_size !== undefined) {
    if (!isProvided(fields.land_size)) {
      missingFields.push('land_size');
    } else {
      const land = Number(fields.land_size);
      if (land < criteria.min_land_size) {
        reasons.push(`Agricultural landholding (${land}) is below minimum ${criteria.min_land_size}.`);
      } else {
        matchedCriteria.push(`Landholding requirement satisfied.`);
      }
    }
  }

  if (criteria.disallowed_taxpayer) {
    const isTaxpayer = fields.is_taxpayer === true || normalize(fields.is_taxpayer) === 'yes';
    if (!isProvided(fields.is_taxpayer)) {
      missingFields.push('is_taxpayer');
    } else if (isTaxpayer) {
      reasons.push('Income tax paying individuals are ineligible under this scheme.');
    } else {
      matchedCriteria.push('Non-taxpayer requirement satisfied.');
    }
  }

  if (criteria.disallowed_house_owner) {
    const ownsHouse = fields.owns_house === true || normalize(fields.owns_house) === 'yes';
    if (!isProvided(fields.owns_house)) {
      missingFields.push('owns_house');
    } else if (ownsHouse) {
      reasons.push('Applicants already owning a pucca house are ineligible under this scheme.');
    } else {
      matchedCriteria.push('Housing ownership requirement satisfied.');
    }
  }

  if (criteria.required_ration_types?.length) {
    if (!isProvided(fields.ration_card_type)) {
      missingFields.push('ration_card_type');
    } else {
      const allowed = criteria.required_ration_types.map(normalize);
      if (!allowed.includes(normalize(fields.ration_card_type))) {
        reasons.push(
          `Ration card type "${fields.ration_card_type}" is not eligible (required: ${criteria.required_ration_types.join(', ')}).`
        );
      } else {
        matchedCriteria.push(`Ration card requirement satisfied.`);
      }
    }
  }

  if (criteria.required_fitness) {
    const passed = fields.fitness_passed === true || normalize(fields.fitness_passed) === 'yes';
    if (!isProvided(fields.fitness_passed)) {
      missingFields.push('fitness_passed');
    } else if (!passed) {
      reasons.push('Physical fitness and vision self-certification is required.');
    } else {
      matchedCriteria.push('Fitness declaration satisfied.');
    }
  }

  const isEligible = reasons.length === 0 && missingFields.length === 0;

  return {
    isEligible,
    reasons:
      reasons.length > 0
        ? reasons
        : missingFields.length > 0
          ? [`Missing required fields for full assessment: ${missingFields.join(', ')}.`]
          : ['All configured preliminary criteria are satisfied.'],
    missingFields,
    matchedCriteria,
    disclaimer: PRELIMINARY_DISCLAIMER
  };
};
