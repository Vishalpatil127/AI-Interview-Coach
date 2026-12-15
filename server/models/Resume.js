import mongoose from 'mongoose';

const { Schema, model } = mongoose;

const ProjectSchema = new Schema(
  {
    name: { type: String, default: '' },
    description: { type: String, default: '' },
    technologies: { type: [String], default: [] },
    contributions: { type: [String], default: [] },
  },
  { _id: false }
);

const ParsedDataSchema = new Schema(
  {
    skills: { type: [String], default: [] },
    programmingLanguages: { type: [String], default: [] },
    frameworks: { type: [String], default: [] },
    databases: { type: [String], default: [] },
    tools: { type: [String], default: [] },
    projects: { type: [ProjectSchema], default: [] },
    workExperience: { type: [String], default: [] },
    internships: { type: [String], default: [] },
    certifications: { type: [String], default: [] },
    education: { type: [String], default: [] },
    areasOfSpecialization: { type: [String], default: [] },
    experienceLevel: { type: String, default: '' },
    pastRoles: { type: [String], default: [] },
    summary: { type: String, default: '' },
  },
  { _id: false }
);

const ResumeSchema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  rawText: { type: String, default: '' },
  parsedData: { type: ParsedDataSchema, default: () => ({}) },
  createdAt: { type: Date, default: Date.now },
});

// Index for quick lookup of latest resume per user
ResumeSchema.index({ userId: 1, createdAt: -1 });

const Resume = model('Resume', ResumeSchema);

export default Resume;
