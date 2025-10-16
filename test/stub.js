const sinon = require('sinon')
const mongoose = require('mongoose')

/**
 * Stub for Mongoose Model.save() - Mongoose 7+ Version
 * Uses native promise-based API
 */
sinon.stub(mongoose.Model.prototype, 'save').callsFake(async function() {
  // In Mongoose 7+, validate() returns a promise
  await this.validate()
  
  // Mark as saved
  this.isNew = false
  
  return this
})
