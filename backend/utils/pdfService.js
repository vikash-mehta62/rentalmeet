const {
  generateExactPartnerCertificatePdf,
  generateExactSubscriptionInvoicePdf,
  generateExactVenueDossierPdf
} = require('./exactJsPdfTemplates');
const {
  generateMmtBookingInvoicePdf,
  generateMmtVenueQuotationPdf,
  generateMmtInvitationPdf,
  generateMmtEnquiryPdf,
  generateMmtOfflineBookingPdf,
  generateMmtServiceBookingPdf,
  generateMmtServiceQuotationPdf
} = require('./mmtPdfTemplates');

module.exports = {
  generateVenueDossierPdf: generateExactVenueDossierPdf,
  generatePartnerCertificatePdf: generateExactPartnerCertificatePdf,
  generateSubscriptionInvoicePdf: generateExactSubscriptionInvoicePdf,
  generateBookingInvoicePdf: generateMmtBookingInvoicePdf,
  generateVenueQuotationPdf: generateMmtVenueQuotationPdf,
  generateInvitationPdf: generateMmtInvitationPdf,
  generateEnquiryPdf: generateMmtEnquiryPdf,
  generateOfflineBookingPdf: generateMmtOfflineBookingPdf,
  generateServiceBookingPdf: generateMmtServiceBookingPdf,
  generateServiceQuotationPdf: generateMmtServiceQuotationPdf
};
