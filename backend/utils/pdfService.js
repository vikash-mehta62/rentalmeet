const {
  generateExactPartnerCertificatePdf
} = require('./exactJsPdfTemplates');
const {
  generateMmtVenueDossierPdf,
  generateMmtSubscriptionInvoicePdf,
  generateMmtBookingInvoicePdf,
  generateMmtVenueQuotationPdf,
  generateMmtServiceQuotationPdf,
  generateMmtInvitationPdf,
  generateMmtEnquiryPdf,
  generateMmtOfflineBookingPdf,
  generateMmtServiceBookingPdf,
  generateMmtAmbassadorProfilePdf
} = require('./mmtPdfTemplates');

module.exports = {
  generateVenueDossierPdf: generateMmtVenueDossierPdf,
  generatePartnerCertificatePdf: generateExactPartnerCertificatePdf,
  generateSubscriptionInvoicePdf: generateMmtSubscriptionInvoicePdf,
  generateBookingInvoicePdf: generateMmtBookingInvoicePdf,
  generateVenueQuotationPdf: generateMmtVenueQuotationPdf,
  generateInvitationPdf: generateMmtInvitationPdf,
  generateEnquiryPdf: generateMmtEnquiryPdf,
  generateOfflineBookingPdf: generateMmtOfflineBookingPdf,
  generateServiceBookingPdf: generateMmtServiceBookingPdf,
  generateServiceQuotationPdf: generateMmtServiceQuotationPdf,
  generateAmbassadorProfilePdf: generateMmtAmbassadorProfilePdf
};
