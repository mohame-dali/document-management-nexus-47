
const IncomingDocument = require('../../models/IncomingDocument');
const ErrorResponse = require('../../utils/errorResponse');
const { escapeRegex, sanitizeSearchQuery } = require('../../utils/regexUtils');
const { resolveIncomingAccessContext } = require('../../utils/incomingVisibilityHelper');

// @desc    Search incoming documents
// @route   GET /api/incoming-documents/search
// @access  Private
exports.searchIncomingDocuments = async (req, res, next) => {
  try {
    const { q, year, dateFrom, dateTo, serialNumber, subject, source, page, limit } = req.query;
    
    // Build the query object
    let query = { isDeleted: false };
    
    // Text search in multiple fields (with optional OCR toggle)
    const { includeOcr } = req.query;
    const shouldIncludeOcr = includeOcr === undefined || includeOcr === 'true' || includeOcr === true;
    const safeQ = sanitizeSearchQuery(q);
    if (safeQ) {
      const orConditions = [
        { subject: { $regex: safeQ, $options: 'i' } },
        { source: { $regex: safeQ, $options: 'i' } },
        { description: { $regex: safeQ, $options: 'i' } },
        { activity: { $regex: safeQ, $options: 'i' } }
      ];
      if (shouldIncludeOcr) {
        orConditions.push({ ocrText: { $regex: safeQ, $options: 'i' } });
      }
      query.$or = orConditions;
    }
    
    // Filter by source if provided
    if (source && typeof source === 'string') {
      const safeSource = escapeRegex(source.trim().slice(0, 200));
      if (safeSource) {
        query.source = { $regex: safeSource, $options: 'i' };
      }
    }
    
    // Filter by year if provided (support single year or array of years)
    const years = req.query['years[]'] || req.query.years || year;
    if (years) {
      if (Array.isArray(years)) {
        const parsedYears = years.map(y => parseInt(y)).filter(y => !isNaN(y));
        if (parsedYears.length === 1) {
          query.year = parsedYears[0];
        } else if (parsedYears.length > 1) {
          query.year = { $in: parsedYears };
        }
      } else if (typeof years === 'string' && years.includes(',')) {
        const parsedYears = years.split(',').map(y => parseInt(y.trim())).filter(y => !isNaN(y));
        if (parsedYears.length === 1) {
          query.year = parsedYears[0];
        } else if (parsedYears.length > 1) {
          query.year = { $in: parsedYears };
        }
      } else {
        const parsedYear = parseInt(years);
        if (!isNaN(parsedYear)) {
          query.year = parsedYear;
        }
      }
    }
    
    // Filter by serial number if provided
    if (serialNumber) {
      query.serialNumber = parseInt(serialNumber);
    }
    
    // Filter by subject if provided
    if (subject && typeof subject === 'string') {
      const safeSubject = escapeRegex(subject.trim().slice(0, 200));
      if (safeSubject) {
        query.subject = { $regex: safeSubject, $options: 'i' };
      }
    }
    
    // Date range filter
    if (dateFrom || dateTo) {
      query.arrivalDate = {};
      if (dateFrom) {
        query.arrivalDate.$gte = new Date(dateFrom);
      }
      if (dateTo) {
        query.arrivalDate.$lte = new Date(dateTo);
      }
    }
    
    // Filter by department for standard roles (not for Director, AdminTuningDesk, Admin, BO, Bureau Directeur)
    const accessCtx = await resolveIncomingAccessContext(req.user);
    if (!accessCtx.hasPrivilegedIncomingAccess) {
      if (!accessCtx.activeDeptId) {
        return next(new ErrorResponse('No active department selected', 403));
      }
      query['assignedTo.id'] = accessCtx.activeDeptId;
    }
    
    // Pagination parameters
    const pageNum = parseInt(page) || 1;
    const limitNum = Math.min(parseInt(limit) || 20, 100); // Max 100 per request
    const skip = (pageNum - 1) * limitNum;

    // Get total count for hasMore calculation
    const totalCount = await IncomingDocument.countDocuments(query);
    
    console.log('Incoming documents search query:', query);
    
    const documents = await IncomingDocument.find(query)
      .populate('assignedTo.id')
      .populate('responsibleUser', 'username photo')
      .populate('answer')
      .populate('folder')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limitNum);

    // Calculate if there are more pages
    const hasMore = (pageNum * limitNum) < totalCount;
    
    res.status(200).json({
      success: true,
      count: documents.length,
      totalCount,
      page: pageNum,
      limit: limitNum,
      hasMore,
      data: documents
    });
  } catch (err) {
    console.error('Search error:', err);
    next(err);
  }
};
