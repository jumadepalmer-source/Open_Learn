const refs = {
  algebra: "https://ocw.mit.edu/courses/18-06sc-linear-algebra-fall-2011/",
  inference:
    "https://ocw.mit.edu/courses/18-05-introduction-to-probability-and-statistics-spring-2022/",
  ode: "https://ocw.mit.edu/courses/18-03sc-differential-equations-fall-2011/",
  optimization:
    "https://ocw.mit.edu/courses/6-253-convex-analysis-and-optimization-spring-2012/",
  modelling:
    "https://ocw.mit.edu/courses/18-650-statistics-for-applications-fall-2016/",
  fem: "https://ocw.mit.edu/courses/2-092-finite-element-analysis-of-solids-and-fluids-i-fall-2009/",
};
const algebra = `## Before you begin
You should be comfortable with vectors, simultaneous equations and matrix multiplication. By the end, you should be able to distinguish a solvable system from an approximation problem and explain what its residual means.

## Systems and rank
A linear system is written as Ax = b. Row reduction preserves the solution set. A pivot identifies an independent constraint; the rank counts pivots. A consistent system with a free variable has more than one solution. An inconsistent row such as 0 = 1 means there is no solution.

For A = [[2,1],[1,3]] and b = [5,5], elimination gives x = [2,1]. Always substitute back: [2*2+1, 2+3*1] = [5,5]. Avoid calculating an explicit inverse merely to solve a system; a factorization is usually preferable in numerical work.

## When observations do not fit exactly
Suppose a straight-line model y = a + bx is fitted to the observations (0,1), (1,2), (2,2). The design matrix has rows [1,0], [1,1], [1,2]. No line passes through all three points, so minimize the sum of squared residuals.

The normal equations are (A transpose * A) * theta = A transpose * y. Here the left matrix is [[3,3],[3,5]] and the right vector is [5,6]. The solution is intercept a = 7/6 and slope b = 1/2. The fitted values are [7/6, 5/3, 13/6]; the residuals y - fitted are [-1/6, 1/3, -1/6]. Their sum is zero and the residual is orthogonal to both columns of A. The squared residual norm is 1/6.

## Numerical interpretation
The normal equations explain projections, but forming A transpose * A can worsen conditioning. QR or SVD methods are generally preferable for computation. If columns are dependent, the coefficient vector is not uniquely identified without an additional convention or regularization.

## Eigenvalues and modelling
For the diagonal matrix diag(2,3), the coordinate directions are eigenvectors with eigenvalues 2 and 3. In a repeated update x_next = A*x, eigenvalues describe how those components grow or decay. Check the assumptions before translating this observation to a physical model.

## Check your understanding
Why is a small residual not proof that a model predicts unseen observations well? The residual describes agreement with fitted data; it does not test new data, measurement assumptions or omitted variables.`;
const inference = `## Start with a question and a sampling plan
Define the population, measurement and parameter before calculating a statistic. An independent random sample supports different claims from a convenience sample. A large sample alone cannot repair systematic selection bias.

## Describe the sample
Use the original measurements 8, 9, 10, 11 and 12. The sample size is 5, the mean is 10, the sum of squared deviations from the mean is 10 and the sample variance is 10/(5-1) = 2.5. The sample standard deviation is approximately 1.5811. Variance uses squared measurement units; standard deviation uses the original units.

## Standard error is not standard deviation
The estimated standard error of the mean is s/sqrt(n), approximately 0.7071 here. It describes variability of the sample mean under the sampling model. It is not the spread of individual observations. Dependence or clustering can make this simple formula inappropriate.

## A confidence interval with unknown variance
For independent normal observations with unknown variance, a two-sided 95% interval is mean +/- t-critical * s/sqrt(n), using n-1 degrees of freedom. For these five values, t-critical is approximately 2.7764, giving about [8.0368,11.9632]. Normality matters particularly with a small sample; inspect the context and data rather than relying on the formula alone.

A frequentist 95% procedure covers the fixed population mean in 95% of repeated samples under its assumptions. After this interval has been calculated, that statement is not a 95% probability assignment to the fixed parameter.

## A hypothesis test
To test a mean of 9 against a two-sided alternative, t = (10-9)/0.7071, approximately 1.4142. Its magnitude is below the 5% two-sided critical value of 2.7764, so this example does not reject that null. Failure to reject is not proof of equality. Report the estimated effect and its uncertainty as well as the decision.

## Known-variance comparison
If a separate model genuinely supplies a known population standard deviation of 5, a normal sample of size 100 and mean 50 gives standard error 0.5. A normal 95% interval is [49.02,50.98]. Do not substitute this calculation for the small-sample unknown-variance example.

## Explain the result
Describe the sampling assumptions, measurement units, method and limitations in ordinary language. A narrow interval cannot compensate for a biased measurement process.`;
const ode = `## Translate a physical model into mathematics
For a mass connected to a linear spring and a viscous damper, a common model is m*u'' + c*u' + k*u = F(t). Displacement u is in metres, mass m in kilograms, damping c in newton-seconds per metre, spring stiffness k in newtons per metre and force F in newtons. Every term must have force units.

## Homogeneous response
For zero forcing, substitute an exponential trial solution to obtain m*r^2 + c*r + k = 0. Positive m and k are assumed. With positive damping, the sign of c^2 - 4*m*k separates underdamped, critically damped and overdamped cases. These categories describe the linear model; they are not substitutes for validating its physical assumptions.

## A complete initial-value example
Let m = 1 kg, c = 2 N*s/m and k = 5 N/m, with F = 0. The roots are -1 +/- 2i, so u(t) = exp(-t)*(A*cos(2t)+B*sin(2t)). For u(0)=1 m and u'(0)=0, A=1 and B=1/2. Thus u(t)=exp(-t)*(cos(2t)+0.5*sin(2t)).

Check the initial velocity: u'(0) = -A + 2*B = 0. The exponential envelope decays, while the oscillation frequency is 2 radians per second. Frequency in hertz would be 2/(2*pi), not 2 Hz.

## First-order state form
Set v = u'. Then [u',v'] = [v, (F-c*v-k*u)/m]. This representation is useful for numerical integrators and control models. State the time step, method and tolerance when computing a response. Compare numerical output with the exact homogeneous solution before adding a complicated load.

## Energy check
For zero forcing, mechanical energy is 0.5*m*v^2 + 0.5*k*u^2. Its derivative is -c*v^2, which is non-positive for c >= 0. Unexpected persistent energy growth can reveal a modelling, implementation or time-step problem.

## Practice and interpretation
For m=1 and k=5, critical damping requires c=2*sqrt(5), approximately 4.4721 N*s/m. Explain why increasing damping changes the response rather than the mass or spring stiffness. Consider where a real system might violate linear spring or viscous damping assumptions.`;
const optimization = `## The graduate-level question
An optimizer should produce a defensible solution and a statement about why its stopping rule is meaningful. Distinguish convexity, strict convexity, numerical convergence and good conditioning.

## Positive-definite quadratics
Let f(x)=0.5*x transpose*Q*x - b transpose*x, where Q is symmetric positive definite. The gradient is Q*x-b and the Hessian is Q. A zero gradient gives the unique minimizer. If Q is merely positive semidefinite, uniqueness and existence need additional analysis.

## A checkable example
Choose Q=diag(4,2) and b=[8,4]. Then f(x)=2*x1^2+x2^2-8*x1-4*x2. The unique minimizer is [2,2], the minimum value is -12, the smallest curvature is 2 and the largest curvature is 4. The spectral condition number is 2.

## Gradient iterations
Use x_next=x-alpha*(Q*x-b). A standard conservative step is alpha=1/L=1/4, where L is the largest eigenvalue of Q. Starting at [0,0], the first two iterates are [2,1] and [2,1.5], with objective values -11 and -11.75. For this positive-definite quadratic, constant steps satisfy convergence when 0 < alpha < 2/L. The boundary alpha=2/L can fail to converge in the highest-curvature direction.

## Newton's method
Solve Q*p = -(Q*x-b), then update x+p. With an exact linear solve and no constraints, Newton reaches the minimizer of this quadratic in one step. For a general smooth objective this exact one-step property does not apply; line search or trust-region safeguards and curvature checks may be needed.

## Constraints and optimality
For equality-constrained convex problems, introduce a multiplier and examine stationarity together with primal feasibility. With inequality constraints, complementary slackness and dual feasibility enter the Karush-Kuhn-Tucker conditions. Appropriate regularity conditions matter when interpreting necessity or strong duality.

## Verification
Record the objective, gradient norm, constraint residual and scale-sensitive tolerances. A small step can result from poor scaling or a failed search, so it is not by itself evidence of optimality. Check a simple analytic case before using a solver on a research problem.`;
const modelling = `## Likelihood starts with a model
Specify the observed variables, independence structure and parameter space. A likelihood treats the observed data as fixed and varies the parameter. It is not automatically a probability distribution over that parameter.

## Normal mean with known variance
For independent normal measurements with known variance sigma^2, the log likelihood for mu differs from -sum((y-mu)^2)/(2*sigma^2) by a constant. Differentiating gives the maximum-likelihood mean equal to the sample mean. If the variance is also estimated by maximum likelihood, its denominator is n; the usual unbiased sample variance instead uses n-1.

## Regression and identifiability
In y=X*beta+epsilon, ordinary least squares minimizes the residual sum of squares. A unique coefficient estimate requires independent design columns. Normal errors with constant variance support familiar exact small-sample inferential formulas; correlation, non-constant variance and selection can change those claims.

## Ridge regularization with a transparent example
Take centred predictor x=[-1,0,1] and centred response y=[-1,1,0]. The sum of x*y is 1 and the sum of x^2 is 2. Minimizing sum((y-beta*x)^2)+lambda*beta^2 gives beta=1/(2+lambda). For lambda=0 the slope is 0.5; for lambda=2 it is 0.25. This expression uses a sum-of-squares objective; scaling the loss by n changes the numerical meaning of lambda. An intercept is commonly left unpenalized.

## Assessment without leakage
Keep an evaluation set separate from model and penalty selection. Estimate scaling, imputation and feature transformations from training folds only, then apply them to their validation folds. Select the penalty inside cross-validation and assess the final chosen procedure on genuinely held-out data. Training fit alone favours overly flexible models.

## Inference and prediction answer different questions
A smaller predictive error does not by itself justify a causal statement or a standard coefficient confidence interval after selection. Describe the target, data-generating assumptions, estimator and uncertainty method separately.

## Reporting checklist
Explain units, missing-data handling, design rank, penalty convention and how observations were split. Inspect residual patterns, influential observations and the scientific plausibility of the model before interpreting coefficients.`;
const fem = `## From a differential equation to a weak form
For a straight, linearly elastic axial bar, let E be Young's modulus, A cross-sectional area and u axial displacement. With distributed axial load q, a common strong form is -(E*A*u')'=q. Multiply by an admissible test function and integrate by parts. The weak form contains the integral of E*A*u'*v' and the applied load functional, including boundary traction.

## A linear element
For a two-node element of length L_e with constant E and A, use linear shape functions. Their displacement derivative is constant. The element stiffness is (E*A/L_e)*[[1,-1],[-1,1]]. Its rigid translation mode explains why an unconstrained element stiffness is singular.

## Assembly and constraints
Add each element's entries into global rows and columns using its node connectivity. For a fixed displacement, eliminate the constrained degree of freedom or use a consistent equivalent method. The reduced stiffness should be symmetric positive definite for this connected, positively stiff bar once its rigid translation has been removed.

## A two-element benchmark
Consider a bar of total length 2 m, divided into two equal 1 m elements, with E=200e9 Pa and A=1e-4 m^2. Fix the left end and apply 1000 N at the right end, with no distributed load. Each element has stiffness scale 20e6 N/m. The assembled stiffness is 20e6*[[1,-1,0],[-1,2,-1],[0,-1,1]].

With u1=0, the reduced equations give u2=5e-5 m and u3=1e-4 m. Each element strain is 5e-5 and the axial stress is 10e6 Pa, or 10 MPa. The left reaction is -1000 N when positive force points to the right. Check equilibrium rather than reporting only the displacement plot.

## Verification versus physical validation
Compare with the exact uniform-bar relation u(x)=F*x/(E*A). This simple problem is represented exactly by linear elements because its displacement is linear. A more complex load or geometry needs a refinement study and an appropriate error measure. More elements cannot repair an unsuitable constitutive model or an incorrect boundary condition.

## Responsible interpretation
Track units, connectivity, reactions, strain energy and solver residuals. State the small-strain, axial and linear-elastic assumptions. The benchmark is an educational verification problem, not a design approval.`;
const practice = {
  algebra: `## Practice paper — 45 minutes, 30 marks
1. Solve [[2,1],[1,3]]*x=[5,5] and verify both equations. (6 marks)
2. Give the rank and solution family of [[1,2],[2,4]]*x=[3,6]. Explain what changes if the last right-hand entry is 7. (8 marks)
3. Fit a line to (0,1),(1,2),(2,2) by least squares. Give its residual vector and squared norm. (10 marks)
4. Find eigenvalues and eigenvectors of diag(2,3), then explain the effect of repeated multiplication. (6 marks)

## Worked answer guide
1. x=[2,1], giving [5,5] on substitution.
2. Rank is 1. Set x2=t, so x1=3-2*t. A right-hand vector [3,7] is inconsistent because its second entry is not twice the first.
3. The normal equations have matrix [[3,3],[3,5]] and right vector [5,6]. Intercept=7/6 and slope=1/2. Residuals=[-1/6,1/3,-1/6]; squared norm=1/6. The residual is orthogonal to the design columns.
4. Eigenvalues are 2 and 3 with coordinate eigenvectors [1,0] and [0,1]. After k multiplications those components scale by 2^k and 3^k.

## After the calculation
Explain why rank, units and a residual check should accompany a numerical answer. Compare the exact calculations with a QR-based numerical least-squares routine.`,
  inference: `## Excel lab
Open the attached workbook. Its Data sheet contains the five original measurements 8,9,10,11,12. The Summary sheet includes COUNT, AVERAGE, VAR.S and STDEV.S formulas. Recalculate the workbook in Excel or another compatible spreadsheet.

## Tasks
Compute n, the sample mean, sample variance, standard deviation and standard error. Construct a two-sided 95% t interval using four degrees of freedom. Explain why the standard error is smaller than the standard deviation here. Repeat after changing the final observation from 12 to 20 and discuss sensitivity to the unusually large observation.

## Checked starting results
n=5; mean=10; sample variance=2.5; standard deviation approximately 1.581139; standard error approximately 0.707107. With t-critical approximately 2.776445, the margin is approximately 1.963243 and the interval is approximately [8.036757,11.963243]. These calculations assume independent normal measurements for the small-sample t procedure.

## Interpretation
Write a short conclusion that identifies the parameter, the sampling assumptions and the repeated-sampling meaning of confidence. Do not call the observed interval a 95% posterior probability without specifying a Bayesian model. Changing a cell is an investigation of sensitivity, not a substitute for a new independent sample.`,
  ode: `## Revision slides and guided check
The attached deck reviews a linear mass-spring-damper model, units, characteristic roots and initial conditions. Work through each slide before viewing its calculation.

## Model
m*u''+c*u'+k*u=F(t). For zero forcing with m=1,c=2,k=5, the characteristic roots are -1 +/- 2i. The response is exp(-t)*(A*cos(2t)+B*sin(2t)). Initial displacement 1 and velocity 0 imply A=1 and B=0.5.

## Three checks
Verify u(0)=1 and u'(0)=0. Substitute the response into u''+2*u'+5*u=0. Finally, verify that the unforced mechanical energy decreases according to dE/dt=-c*(u')^2.

## Extend the example
Compute the critical damping c=2*sqrt(m*k). Investigate a slowly varying force using a first-order state formulation. Compare several time steps with the analytic unforced benchmark first. Explain which assumptions would fail for a nonlinear spring or friction that is not proportional to velocity.`,
  optimization: `## Guided computational problem set
Use Q=diag(4,2), b=[8,4] and f(x)=0.5*x transpose*Q*x-b transpose*x. Begin at x=[0,0].

1. Derive the gradient and Hessian. Explain why there is exactly one minimizer.
2. Perform two gradient steps with alpha=1/4. Record both iterates, objective values and gradient norms.
3. Solve for one Newton step. Explain why the one-step result is special to this quadratic with an exact solve.
4. Repeat the gradient calculation with alpha=1/2. Diagnose the highest-curvature component rather than concluding convergence from one component alone.
5. Formulate the equality constraint x1+x2=3 using a multiplier and solve its stationarity equations.

## Worked guide
The gradient is [4*x1-8,2*x2-4] and the Hessian is diag(4,2), which is positive definite. The unconstrained minimizer is [2,2] and f=-12. The first two quarter-step iterates are [2,1] and [2,1.5], with f=-11 and -11.75. The corresponding gradient norms are 2 and 1. A Newton step from zero gives [2,2].
With alpha=1/2 the x1 coordinate alternates between 0 and 4 while x2 reaches 2, so the sequence does not converge. For the equality constraint, stationarity gives x1=2-lambda/4 and x2=2-lambda/2. Thus lambda=4/3 and the constrained minimizer is [5/3,4/3].

## Computational report
Provide the loss convention, tolerance, algorithm, feasibility residual and a check against these exact answers. Distinguish an optimization error from a modelling error.`,
  modelling: `## Ridge regression workbook
The Data sheet contains centred x=[-1,0,1] and centred y=[-1,1,0]. Verify that each has mean zero. The Models sheet compares lambda values 0,0.5,1,2,4 under the objective sum((y-beta*x)^2)+lambda*beta^2.

## Work through the algebra
The cross product sum(x*y) is 1 and sum(x^2) is 2. The fitted slope is therefore 1/(2+lambda). Expected slopes are 0.5,0.4,1/3,0.25,1/6. At lambda=2, predictions are [-0.25,0,0.25] and the residual sum of squares is 1.625. The penalized objective adds 2*(0.25)^2, giving 1.75.

## Investigation
Plot the slope against the penalty and compare training residual sums of squares. Explain why the unpenalized training fit is not a fair automatic choice for future predictions. This three-point demonstration is too small for a convincing model-selection study; describe a suitable separate dataset and validation plan instead of reporting an invented test score.

## Reporting
State whether the loss is a sum or an average, whether an intercept is fitted, how scaling is handled and how a penalty would be selected without using the evaluation set. No real-person or private student data are included in this original workbook.`,
  fem: `## Practice paper — 60 minutes, 40 marks
A uniform axial bar has length 2 m, E=200e9 Pa and A=1e-4 m^2. Divide it into two equal linear elements. The left end is fixed and a 1000 N axial load acts at the right end. Ignore distributed loading.

1. Derive the linear-element stiffness from the strain energy or weak form. Explain its rigid-translation mode. (10 marks)
2. Assemble the three-node global stiffness and impose u1=0. (10 marks)
3. Calculate the two unknown displacements, both element strains and both stresses. (12 marks)
4. Recover the support reaction and compare the result with the exact uniform-bar solution. (8 marks)

## Worked answer guide
The element stiffness is (E*A/L_e)*[[1,-1],[-1,1]], with scale k=20e6 N/m. Assembly gives k*[[1,-1,0],[-1,2,-1],[0,-1,1]]. The reduced system is k*[[2,-1],[-1,1]]*[u2,u3]=[0,1000].
Solving gives u2=5e-5 m and u3=1e-4 m. Each strain is 5e-5; each stress is 10 MPa. Multiplying the full stiffness by the constrained displacement vector gives the left reaction -1000 N and the prescribed right force 1000 N. The exact displacement F*x/(E*A) matches all nodal values.

## Reflection
Explain why a piecewise-linear approximation is exact for this particular uniform, unforced interior problem. Describe one change of load, geometry or material that would require a different approximation or a mesh-convergence study.`,
};
const groups = [
  [
    "algebra",
    "uni-bsc-linear-algebra",
    "uni-bsc-linear-algebra-practice",
    algebra,
  ],
  [
    "inference",
    "uni-bsc-statistical-inference",
    "uni-bsc-statistics-workbook",
    inference,
  ],
  ["ode", "uni-bsc-engineering-mathematics", "uni-bsc-engineering-slides", ode],
  [
    "optimization",
    "uni-msc-convex-optimization",
    "uni-msc-optimization-practice",
    optimization,
  ],
  [
    "modelling",
    "uni-msc-statistical-modelling",
    "uni-msc-ridge-workbook",
    modelling,
  ],
  ["fem", "uni-msc-finite-elements", "uni-msc-finite-elements-practice", fem],
];
export const UNIVERSITY_CONTENT = Object.fromEntries(
  groups.flatMap(([key, notesId, practiceId, notes]) => [
    [
      notesId,
      `${notes}\n\n## Further study\n[Related MIT OpenCourseWare course](${refs[key]}). These notes and their worked examples are original OpenLearn material.`,
    ],
    [
      practiceId,
      `${practice[key]}\n\n## Further study\n[Related MIT OpenCourseWare course](${refs[key]}). This is an original OpenLearn practice resource.`,
    ],
  ]),
);
