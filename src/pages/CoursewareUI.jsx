import React from 'react';
import CatTreeDemo, { CatQueryLesson, MatrixProduct } from '../components/visualizations/CatTreeDemo.jsx';

export default function CoursewareUI() {
  return <div className="page" data-courseware-ui-sample>
    <h1 className="page-title">课件演示样例</h1>
    <CatQueryLesson initialBitsPhase="cells"><CatTreeDemo mode="bits" /></CatQueryLesson>
    <MatrixProduct />
  </div>;
}
