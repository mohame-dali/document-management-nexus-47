
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const userSchema = new mongoose.Schema({
  username: { 
    type: String, 
    required: [true, 'Username is required'], 
    unique: true,
    trim: true 
  },
  password: { 
    type: String, 
    required: [true, 'Password is required'],
    minlength: [8, 'Le mot de passe doit contenir au moins 8 caractères'],
    match: [
      /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/,
      'Le mot de passe doit contenir au moins 8 caractères, une majuscule et un chiffre.'
    ],
    select: false
  },
  role: {
    type: String,
    enum: ['Director', 'Admin', 'AdminDepartment', 'AdminTuningDesk', 'User'],
    required: [true, 'Role is required']
  },
  departments: [
    { type: mongoose.Schema.Types.ObjectId, ref: 'Department' }
  ],
  activeDepartment: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Department',
    default: null
  },
  personnelId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Personnel',
    default: null
  },
  photo: { 
    type: String, 
    default: '' 
  },
  // Folder IDs the user pinned as favorites (synced across devices/browsers)
  favoriteFolders: {
    type: [String],
    default: []
  },
  isActive: { 
    type: Boolean, 
    default: true 
  },
  mustChangePassword: {
    type: Boolean,
    default: false
  },
  failedLoginAttempts: {
    type: Number,
    default: 0
  },
  lockUntil: {
    type: Date,
    default: null
  },
  passwordChangedAt: {
    type: Date,
    default: null
  },
  createdAt: { 
    type: Date, 
    default: Date.now 
  },
  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
  // Soft delete
  lastSeen: {
    type: Date,
    default: null,
    index: true
  },
  isDeleted: {
    type: Boolean,
    default: false,
    index: true
  },
  deletedAt: {
    type: Date,
    default: null
  },
  deletedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null
  }
});

// Check role-specific constraints before save
userSchema.pre('save', function() {
  // Check if AdminTuningDesk has departments assigned
  // AdminTuningDesk is organization-wide / unattached to a single department
  // Note: Director is a real person and can belong to a department (Direction) and have a personnelId
  if (this.role === 'AdminTuningDesk' && this.departments.length > 0) {
    throw new Error(`${this.role} cannot belong to any department`);
  }
});

// Encrypt password using bcrypt
userSchema.pre('save', async function() {
  // Only run this if password was modified
  if (!this.isModified('password')) {
    return;
  }

  // Generate salt and hash once
  const salt = await bcrypt.genSalt(10);
  this.password = await bcrypt.hash(this.password, salt);

  // Record password change timestamp on existing users unless explicitly set
  if (!this.isNew && !this.isModified('passwordChangedAt')) {
    this.passwordChangedAt = new Date();
  }
});

// Sign JWT and return
userSchema.methods.getSignedJwtToken = function() {
  return jwt.sign(
    { id: this._id, iatMs: Date.now() }, 
    process.env.JWT_SECRET || 'votre_secret_super_securise_123', 
    {
      expiresIn: process.env.JWT_EXPIRE || '30d' // Fallback si absent
    }
  );
};

// Check whether user changed password after the JWT was issued
userSchema.methods.changedPasswordAfter = function(jwtPayloadOrTimestamp) {
  if (!this.passwordChangedAt) {
    return false;
  }

  const changedTimeMs = new Date(this.passwordChangedAt).getTime();
  if (!Number.isFinite(changedTimeMs)) {
    return false;
  }

  if (jwtPayloadOrTimestamp && typeof jwtPayloadOrTimestamp === 'object') {
    if (typeof jwtPayloadOrTimestamp.iatMs === 'number') {
      return jwtPayloadOrTimestamp.iatMs < changedTimeMs;
    }
    if (typeof jwtPayloadOrTimestamp.iat === 'number') {
      return jwtPayloadOrTimestamp.iat < Math.floor(changedTimeMs / 1000);
    }
    return false;
  }

  if (typeof jwtPayloadOrTimestamp === 'number') {
    return jwtPayloadOrTimestamp < Math.floor(changedTimeMs / 1000);
  }

  return false;
};

// Match user entered password to hashed password in database
userSchema.methods.matchPassword = async function(enteredPassword) {
  return await bcrypt.compare(enteredPassword, this.password);
};

// Set activeDepartment to the first department if not set and departments exist
userSchema.pre('save', function() {
  if (!this.activeDepartment && this.departments.length > 0) {
    this.activeDepartment = this.departments[0];
  }
});

// Un seul compte utilisateur par fiche Personnel (comptes techniques sans personnelId non concernés)
userSchema.index(
  { personnelId: 1 },
  { unique: true, partialFilterExpression: { personnelId: { $type: 'objectId' } }, name: 'unique_personnel_account' }
);

const User = mongoose.model('User', userSchema);

module.exports = User;
