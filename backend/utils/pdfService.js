const {
  generateMmtVenueDossierPdf,
  generateMmtPartnerCertificatePdf,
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
  generatePartnerCertificatePdf: generateMmtPartnerCertificatePdf,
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
