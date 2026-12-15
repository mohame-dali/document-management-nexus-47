const mongoose = require('mongoose');

/**
 * Index vectoriel pour la recherche sémantique (RAG)
 * Stocke l'embedding de chaque document indexé
 */
const semanticIndexSchema = new mongoose.Schema({
  // ─── Référence vers le document source ───
  documentType: {
    type: String,
    enum: ['incoming', 'outgoing'],
    required: true,
    index: true,
  },
  documentId: {
    type: mongoose.Schema.Types.ObjectId,
    required: true,
    index: true,
  },
  chunkIndex: {
    type: Number,
    default: 0,
    min: 0,
  },
  
  // ─── Contenu indexé ───
  chunkText: {
    type: String,
    default: '',
  },
  sourceText: {
    type: String,
    required: true,
  },

  // ─── Sécurité & rattachement ───
  isConfidential: {
    type: Boolean,
    default: false,
    index: true,
  },
  department: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Department',
    default: null,
    index: true,
  },
  
  // ─── Vecteur d'embedding (dimensions dynamiques selon le modèle actif) ───
  embedding: {
    type: [Number],
    required: true,
  },
  
  // ─── Métadonnées pour filtrage et affichage ───
  metadata: {
    subject: String,
    serialNumber: String,
    year: Number,
    source: String,
    status: String,
    documentDate: Date,
    createdAt: Date,
    // 🆕 RBAC — Isolation par département(s)
    // Pour les entrants : plusieurs départements possibles
    departmentIds: [{
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Department',
      index: true,
    }],
    // Pour les sortants : un seul département émetteur
    departmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Department',
      index: true,
    },
  },
  
  // ─── Versioning ───
  embeddingModel: {
    type: String,
    default: 'bge-m3-q4_k_m.gguf',
  },
  embeddingDimension: {
    type: Number,
    index: true,
  },
  indexedAt: {
    type: Date,
    default: Date.now,
    index: true,
  },
}, {
  timestamps: true,
});

// ─── Index unique composé : multi-chunks par document ───
semanticIndexSchema.index(
  { documentId: 1, documentType: 1, chunkIndex: 1 },
  { unique: true, name: 'unique_doc_chunk_idx' }
);

// ─── Index non-unique pour lookup rapide par document ───
semanticIndexSchema.index(
  { documentType: 1, documentId: 1 },
  { name: 'doc_ref_idx' }
);

// ─── Index pour filtrage par année, confidentialité et compatibilité vectorielle ───
semanticIndexSchema.index({ 'metadata.year': 1 });
semanticIndexSchema.index({ embeddingDimension: 1, embeddingModel: 1 });
semanticIndexSchema.index({ isConfidential: 1, indexedAt: -1 });

// Index composé pour accélérer les requêtes filtrées
semanticIndexSchema.index({ 
  'metadata.departmentIds': 1, 
  documentType: 1 
});

semanticIndexSchema.index({ 
  'metadata.departmentId': 1, 
  documentType: 1 
});

module.exports = mongoose.model('SemanticIndex', semanticIndexSchema);
